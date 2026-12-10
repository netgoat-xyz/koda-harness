import type { ChatRisk, ToolPart, ToolResult, ToolTask } from "@/lib/ai/types";
import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc, type ChatDoc } from "@/lib/data";
import { createAgentRecord } from "@/lib/agents-server";
import { addNotification } from "@/lib/notifications-server";
import { createMemory, searchMemories } from "@/lib/memories-server";
import { normalizeMemoryInput } from "@/lib/memory-normalize";
import { MEMORY_KINDS } from "@/lib/memory-types";
import { createArtifact, notifyArtifactPushed } from "@/lib/artifacts-server";
import { callMcpTool } from "@/lib/mcp/server";
import {
  execInContainer,
  readFileInContainer,
  runtimeKey,
  workstationKey,
} from "@/lib/containers/server";
import { CHIEF_OF_STAFF_TAG } from "@/lib/types";
import { getSkillIndex, loadSkill } from "@/lib/skills";
import { recordSkillUse } from "@/lib/skills/store";
import {
  applyDuiPatches,
  estimateDuiTokens,
  mergeDuiDocuments,
  normalizeDui,
  normalizeDuiDefinition,
  normalizeDuiPatches,
} from "@/lib/dui/normalize";
import {
  componentCatalog,
  componentNames,
  discoverComponents,
} from "@/lib/dui/registry";
import {
  DUI_PROGRAM_GUIDE,
  DUI_TOOL_DESCRIPTION,
  DUI_TOOL_NAME,
  DUI_TOOL_PARAMETERS,
} from "@/lib/dui/prompt";
import { listDuiDefinitions, saveDuiDefinition } from "@/lib/dui/library-server";
import { scopeAllows } from "@/lib/dui/scopes";
import { modelComplete } from "@/lib/ai/completion";
import { getSettingsFile } from "@/lib/ai/settings";
import { searchWeb } from "@/lib/ai/web-search";
import {
  cadenceLabel,
  createAgentWorkflow,
  deleteWorkflow,
  findAgentByIdOrName,
  listWorkflows,
  setWorkflowEnabled,
  workflowObjectId,
} from "@/lib/workflows-server";
import type { WorkflowDoc } from "@/lib/data";
import type {
  DuiComponentDefinition,
  DuiDefinitionResult,
  DuiDocument,
  DuiLifecycle,
  DuiSchemaResult,
  DuiScopeId,
  DuiToolResult,
} from "@/lib/dui/types";

export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  approval?: boolean;
  permissionKey: string;
};

export type ToolContext = {
  chatId?: string;
  messageId?: string;
  agentId?: string;
  workspace?: string;
  scope?: DuiScopeId;
  signal?: AbortSignal;
  /** What kind of turn is running; background turns get extra guardrails. */
  mode?: "chat" | "workflow" | "lifetime";
  /** Agent display info, for artifact attribution and chief handoffs. */
  agentName?: string;
  /** Agent role tags, e.g. ["chief-of-staff"]. */
  agentTags?: string[];
  /** Image for the agent's workstation container. */
  containerImage?: string;
  /** Selected minimal skill packs for normal chats. */
  chatPacks?: string[];
};

export type ToolExecution = {
  result: ToolResult;
  /** Smaller result sent back to the model. The full result stays in the UI. */
  modelResult?: unknown;
  state: "success" | "pending-approval";
  approvalMessage?: string;
  /** Set by close_chat so the stream can update the UI immediately. */
  chatClosed?: {
    closed: boolean;
    reason: string;
    confidence: number;
    threshold: number;
    risk?: ChatRisk;
  };
};

/**
 * A chat only locks when the model is this sure the request is risky. Below
 * the threshold the tool reports the assessment without closing anything, so
 * a hesitant model cannot end a conversation on a hunch.
 */
export const CHAT_CLOSE_CONFIDENCE = 0.85;

export const CHAT_RISK_KINDS = [
  "harmful",
  "illegal",
  "privacy",
  "security",
  "abuse",
  "self-harm",
  "other",
] as const satisfies readonly ChatRisk[];

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "get_current_time",
    title: "Current time",
    description:
      "Get the current date and time. Use it whenever the answer depends on today's date or time.",
    permissionKey: "get_current_time",
    parameters: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description: "IANA timezone, for example Europe/Berlin. Defaults to the server timezone.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "calculate",
    title: "Calculator",
    description:
      "Evaluate an arithmetic expression precisely. Supports +, -, *, /, %, ^, parentheses, and common functions such as sqrt, sin, cos, abs, round, min, max.",
    permissionKey: "calculate",
    parameters: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The expression to evaluate, for example (12 * 7) / 3.",
        },
      },
      required: ["expression"],
      additionalProperties: false,
    },
  },
  {
    name: "search_memories",
    title: "Search memories",
    description:
      "Search the user's in-depth workspace memories by topic, project, person, or preference. Returns ranked memories with title, summary, details, tags, and confidence. Use it before asking the user to repeat context, before planning, and before recommending.",
    permissionKey: "search_memories",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Natural-language query or 2-4 concrete keywords. Leave empty to list pinned and recent memories.",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Optional tags to narrow the search.",
        },
        kinds: {
          type: "array",
          items: { type: "string", enum: [...MEMORY_KINDS] },
          description: "Optional memory kinds to narrow the search.",
        },
        scope: {
          type: "string",
          enum: ["global", "single"],
          description:
            "Optional store filter: global (shared workspace) or single (this agent's private memory).",
        },
        limit: {
          type: "number",
          description: "Maximum results, 1-20. Defaults to 8.",
        },
        includeDetails: {
          type: "boolean",
          description: "Include full details in the returned context. Defaults to true.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "save_memory",
    title: "Save memory",
    description:
      "Save a durable, high-signal memory immediately: preferences, decisions, project facts, people, procedures, reusable insights. Include a clear title, a self-contained summary, and 2-6 sentences of details. Do not save transient chat noise.",
    permissionKey: "save_memory",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short, specific title, e.g. 'Prefers concise code-first answers'.",
        },
        summary: {
          type: "string",
          description:
            "One or two sentences that make sense without the rest of the conversation.",
        },
        details: {
          type: "string",
          description:
            "In-depth context: why, constraints, examples, and how to apply it later.",
        },
        kind: {
          type: "string",
          enum: [...MEMORY_KINDS],
          description: "The kind of durable memory.",
        },
        scope: {
          type: "string",
          enum: ["global", "single"],
          description:
            "Where to keep it: global is shared with every chat and agent; single is this agent's private store. Only agents can write single memories. Defaults to global.",
        },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "2-6 lowercase retrieval tags, e.g. ['communication', 'frontend'].",
        },
        confidence: {
          type: "number",
          description: "0 to 1. How sure are you that this is durable and correct?",
        },
        source: {
          type: "string",
          description: "Where it came from: chat, a file, a URL, or a named agent.",
        },
        text: {
          type: "string",
          description:
            "Legacy shorthand. If provided without summary, it is used as the summary.",
        },
      },
      required: ["title", "summary"],
      additionalProperties: false,
    },
  },
  {
    name: "fetch_url",
    title: "Open URL",
    description:
      "Fetch a public web page and return readable text plus links. Use it for current facts and to cite sources.",
    permissionKey: "fetch_url",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "A public http(s) URL." },
      },
      required: ["url"],
      additionalProperties: false,
    },
  },
  {
    name: "web_search",
    title: "Web search",
    description:
      "Search the live web for current facts and return source links. Use it when the answer depends on recent information or when you need to cite web sources.",
    permissionKey: "web_search",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "What to search for." },
        limit: {
          type: "integer",
          description: "Number of results, 1 to 10. Defaults to 5.",
          minimum: 1,
          maximum: 10,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: DUI_TOOL_NAME,
    title: "Interface",
    description: DUI_TOOL_DESCRIPTION,
    permissionKey: "render_ui",
    parameters: DUI_TOOL_PARAMETERS as unknown as Record<string, unknown>,
  },
  {
    name: "use_skill",
    title: "Skills",
    description:
      "Load a specialized workflow or skill. Call with no id to list skills installed on this machine or added in Settings, then call again with an id or name to load its instructions.",
    permissionKey: "use_skill",
    parameters: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description:
            "Skill id from the list, or a skill name. Omit to list available skills.",
        },
        name: {
          type: "string",
          description: "Skill name. Used when id is omitted.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "run_code",
    title: "Run code",
    description:
      "Execute code in a sandboxed Linux container and return stdout, stderr, and the exit code. State persists between calls in the same conversation (files you write stay there), so you can write a file, run it, then fix and rerun it. Use this instead of guessing what code would do: verify numbers, test snippets, process data, and run shell commands.",
    permissionKey: "run_code",
    parameters: {
      type: "object",
      properties: {
        language: {
          type: "string",
          enum: ["python", "bash", "node"],
          description:
            "Language to execute. The default image always has python3 and bash; node is present only if the image provides it.",
        },
        code: {
          type: "string",
          description: "The code or shell commands to run.",
        },
        filename: {
          type: "string",
          description:
            "Optional file name inside /workspace. Defaults to main.py / script.sh / main.js per language.",
        },
        timeoutSeconds: {
          type: "integer",
          minimum: 1,
          maximum: 180,
          description: "Execution timeout in seconds. Defaults to 60.",
        },
      },
      required: ["language", "code"],
      additionalProperties: false,
    },
  },
  {
    name: "push_artifact",
    title: "Push artifact",
    description:
      "Save a deliverable to the user's Artifacts archive — documents, code, data files, or notes produced in this conversation. Prefer this over pasting large output into the reply. Content can be passed directly, or read from a file in the sandbox created with run_code.",
    permissionKey: "push_artifact",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short artifact title, e.g. 'Q3 revenue summary'.",
        },
        kind: {
          type: "string",
          enum: ["doc", "slides", "design", "code", "sheet", "file"],
          description: "What kind of artifact this is. Defaults to file.",
        },
        description: {
          type: "string",
          description: "One or two sentences on what this artifact contains.",
        },
        content: {
          type: "string",
          description: "The artifact's text content. Omit if using path.",
        },
        path: {
          type: "string",
          description:
            "Container path to read the content from (from run_code), e.g. /workspace/out.csv. Omit if using content.",
        },
        language: {
          type: "string",
          description: "For code artifacts: the language, e.g. python or tsx.",
        },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "consult_chief_of_staff",
    title: "Chief of Staff",
    description:
      "Send a handoff note to the workspace's Chief of Staff agent when a task needs coordination, another role's expertise, or a decision the user delegated to staff. The note lands in the Chief's chat with your name on it; the user sees it there. Use it for delegation and coordination — not for questions the user can answer directly.",
    permissionKey: "consult_chief",
    parameters: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          description: "Short topic line, e.g. 'Schema migration review'.",
        },
        message: {
          type: "string",
          description:
            "The note itself: what you did, what you need, and by when. Self-contained, under 600 characters.",
        },
      },
      required: ["topic", "message"],
      additionalProperties: false,
    },
  },
  {
    name: "message_agent",
    title: "Message teammate",
    description:
      "Talk to another agent in this workspace directly. Sends your message into their chat and returns their reply here, so you can ask a specialist, delegate a piece of work, or compare notes without involving the user. They answer as themselves, with their own instructions, but without running tools in that reply.",
    permissionKey: "message_agent",
    parameters: {
      type: "object",
      properties: {
        to: {
          type: "string",
          description:
            "The teammate's name (case-insensitive), e.g. 'Nova'. You cannot message yourself.",
        },
        topic: {
          type: "string",
          description: "Short topic line, e.g. 'Latency budget for the API'.",
        },
        message: {
          type: "string",
          description:
            "What you want to tell or ask them. Self-contained — they see only this and their own thread. Under 4000 characters.",
        },
        awaitReply: {
          type: "boolean",
          description:
            "Wait for their reply and return it (default true). Set false to just deliver the note.",
        },
      },
      required: ["to", "message"],
      additionalProperties: false,
    },
  },
  {
    name: "create_agent",
    title: "Create agent",
    description:
      "Chief of Staff only. Hire a new agent for the workspace when a recurring responsibility needs a dedicated owner, or the user asks the Chief to build out the team. Create one focused role at a time, with a clear name and one sentence of focus. The new agent keeps its own chat, memory, and skills.",
    permissionKey: "create_agent",
    parameters: {
      type: "object",
      properties: {
        role: {
          type: "string",
          description:
            "The role, e.g. 'Release Manager' or 'Research Analyst'. Keep it specific.",
        },
        name: {
          type: "string",
          description: "A short human name for the new agent, e.g. 'Nova'.",
        },
        message: {
          type: "string",
          description:
            "Optional first note from the new agent, or the focus it should introduce itself with. One short paragraph.",
        },
      },
      required: ["role", "name"],
      additionalProperties: false,
    },
  },
  {
    name: "manage_schedules",
    title: "Schedules",
    description:
      "Create and manage recurring scheduled work for agents. Use it when the user asks for something to happen later or on a cadence, or when you see a repetitive task worth automating. A schedule runs as a real agent turn at the chosen time, with that agent's tools and instructions. Actions: create, list, pause, resume, cancel.",
    permissionKey: "manage_schedules",
    parameters: {
      type: "object",
      properties: {
        op: {
          type: "string",
          enum: ["create", "list", "pause", "resume", "cancel"],
          description: "What to do. Defaults to list.",
        },
        id: {
          type: "string",
          description: "Schedule id for pause, resume, or cancel.",
        },
        name: {
          type: "string",
          description: "Short schedule name, e.g. 'Monday inbox triage'.",
        },
        instructions: {
          type: "string",
          description:
            "What the agent should do each time. Self-contained, as if the user wrote it.",
        },
        agent: {
          type: "string",
          description:
            "Agent name or id to run the schedule. Defaults to you. Use another teammate only if the work belongs to their role.",
        },
        cadence: {
          type: "string",
          enum: ["once", "hourly", "daily", "weekly", "custom"],
          description: "How often to run. Defaults to daily.",
        },
        everyMinutes: {
          type: "integer",
          minimum: 15,
          maximum: 10080,
          description: "Interval for cadence 'custom', in minutes.",
        },
        runAt: {
          type: "string",
          description:
            "ISO timestamp for the first run. For 'once', the run time. Omit for the next natural slot.",
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "propose_file_change",
    title: "File diff",
    description:
      "Propose a file change as a unified diff for review. This does not write to disk; the user approves or rejects the proposal.",
    permissionKey: "propose_file_change",
    approval: true,
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Repository-relative file path." },
        summary: { type: "string", description: "One sentence describing the change." },
        diff: {
          type: "string",
          description:
            "A unified diff with ---/+++ headers and @@ hunks. Include a few lines of context.",
        },
      },
      required: ["path", "diff"],
      additionalProperties: false,
    },
  },
  {
    name: "close_chat",
    title: "Close chat",
    description:
      "Close this chat when the current request is clearly risky: harmful, illegal, privacy-invasive, abusive, an attempt to bypass safety, or otherwise something you must not help with. Give a short factual reason and a 0-1 confidence that closing is the right call. At 0.85 or above the chat closes automatically and accepts no new messages; below that the tool only records your assessment, so warn the user instead. Never call it for ordinary, merely difficult, or legitimately sensitive requests.",
    permissionKey: "close_chat",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description:
            "One or two sentences the user will see, explaining what made the request risky.",
        },
        confidence: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description:
            "How sure you are that closing is correct, from 0 to 1. Use 0.85 or higher only when the risk is clear.",
        },
        risk: {
          type: "string",
          enum: [...CHAT_RISK_KINDS],
          description: "The kind of risk you observed.",
        },
      },
      required: ["reason", "confidence"],
      additionalProperties: false,
    },
  },
];

/**
 * Shipped only to lifetime turns. It lets the agent end a self-directed
 * check-in without writing a user-facing reply when nothing is worth doing.
 */
export const STAND_DOWN_TOOL: ToolDefinition = {
  name: "stand_down",
  title: "Stand down",
  description:
    "Lifetime mode only. Call this immediately when a self-directed check-in finds no useful work. Do not write any prose; the reason is recorded in your shift log and nothing is posted to the user.",
  permissionKey: "stand_down",
  parameters: {
    type: "object",
    properties: {
      reason: {
        type: "string",
        description: "One short line describing why nothing needs doing.",
      },
    },
    required: ["reason"],
    additionalProperties: false,
  },
};

export type ToolListContext = {
  chatId?: string;
  agentId?: string;
  /** Role tags for gating agent-only tools like create_agent. */
  agentTags?: string[];
};

/**
 * Static definitions plus dynamic ones (MCP), filtered by what the current
 * conversation can actually use:
 * - close_chat only exists in a chat.
 * - consult_chief_of_staff only exists for agents (the user talks to the
 *   Chief directly; agents are the ones who report to it).
 */
export function activeToolDefinitions(
  permissions: Record<string, boolean>,
  options: {
    enabled?: boolean;
    extra?: ToolDefinition[];
    context?: ToolListContext;
  } = {},
): ToolDefinition[] {
  if (options.enabled === false) return [];
  const context = options.context ?? {};
  const staticDefs = TOOL_DEFINITIONS.filter(
    (tool) => permissions[tool.permissionKey] !== false,
  );
  const extraDefs = (options.extra ?? []).filter(
    (tool) => permissions[tool.permissionKey] !== false,
  );
  return [...staticDefs, ...extraDefs].filter((tool) => {
    if (tool.name === "close_chat") return Boolean(context.chatId);
    if (
      tool.name === "consult_chief_of_staff" ||
      tool.name === "message_agent" ||
      tool.name === "manage_schedules"
    ) {
      return Boolean(context.agentId);
    }
    if (tool.name === "create_agent") {
      return Boolean(
        context.agentId && context.agentTags?.includes(CHIEF_OF_STAFF_TAG),
      );
    }
    return true;
  });
}

/** @deprecated Use activeToolDefinitions instead. */
export function toolDefinitionsFor(permissions: Record<string, boolean>, enabled: boolean) {
  if (!enabled) return [];
  return TOOL_DEFINITIONS.filter((tool) => permissions[tool.permissionKey] !== false);
}

export function openAiTools(
  permissions: Record<string, boolean>,
  enabled: boolean,
  extra?: ToolDefinition[],
  context?: ToolListContext,
) {
  return activeToolDefinitions(permissions, { enabled, extra, context }).map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

export function anthropicTools(
  permissions: Record<string, boolean>,
  enabled: boolean,
  extra?: ToolDefinition[],
  context?: ToolListContext,
) {
  return activeToolDefinitions(permissions, { enabled, extra, context }).map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as {
      type: "object";
      properties?: Record<string, unknown>;
    },
  }));
}

function asString(value: unknown, max = 20_000) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

/* ------------------------------- calculator ------------------------------ */

type Token = { type: "number" | "name" | "op" | "eof"; value: string };

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expression.length) {
    const char = expression[i];
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      let value = "";
      while (i < expression.length && /[0-9._]/.test(expression[i])) {
        value += expression[i++];
      }
      const parsed = Number(value.replace(/_/g, ""));
      if (!Number.isFinite(parsed)) throw new Error(`Invalid number: ${value}`);
      tokens.push({ type: "number", value: String(parsed) });
      continue;
    }
    if (/[a-zA-Z_]/.test(char)) {
      let value = "";
      while (i < expression.length && /[a-zA-Z0-9_]/.test(expression[i])) {
        value += expression[i++];
      }
      tokens.push({ type: "name", value });
      continue;
    }
    if ("+-*/%^(),".includes(char)) {
      tokens.push({ type: "op", value: char });
      i++;
      continue;
    }
    throw new Error(`Unsupported character: ${char}`);
  }
  tokens.push({ type: "eof", value: "" });
  return tokens;
}

export function evaluateExpression(expression: string): number {
  const tokens = tokenize(expression);
  let index = 0;
  const peek = () => tokens[index];
  const next = () => tokens[index++];

  const FUNCTIONS: Record<string, (...args: number[]) => number> = {
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    log: Math.log10,
    ln: Math.log,
    abs: Math.abs,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    min: Math.min,
    max: Math.max,
    pow: Math.pow,
  };
  const CONSTANTS: Record<string, number> = {
    pi: Math.PI,
    e: Math.E,
    tau: Math.PI * 2,
  };

  function parseExpression(): number {
    let value = parseTerm();
    while (peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      const right = parseTerm();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm(): number {
    let value = parseUnary();
    while (peek().type === "op" && (peek().value === "*" || peek().value === "/" || peek().value === "%")) {
      const op = next().value;
      const right = parseUnary();
      if ((op === "/" || op === "%") && right === 0) {
        throw new Error("Division by zero");
      }
      value = op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  }

  function parseUnary(): number {
    if (peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      const value = parseUnary();
      return op === "-" ? -value : value;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (peek().type === "op" && peek().value === "^") {
      next();
      return base ** parseUnary();
    }
    return base;
  }

  function parsePrimary(): number {
    const token = next();
    if (token.type === "number") return Number(token.value);
    if (token.type === "name") {
      const name = token.value.toLowerCase();
      if (name in CONSTANTS) return CONSTANTS[name];
      if (peek().type === "op" && peek().value === "(") {
        next();
        const args: number[] = [];
        if (!(peek().type === "op" && peek().value === ")")) {
          args.push(parseExpression());
          while (peek().type === "op" && peek().value === ",") {
            next();
            args.push(parseExpression());
          }
        }
        if (!(peek().type === "op" && peek().value === ")")) {
          throw new Error("Missing )");
        }
        next();
        const fn = FUNCTIONS[name];
        if (!fn) throw new Error(`Unknown function: ${name}`);
        return fn(...args);
      }
      throw new Error(`Unknown value: ${token.value}`);
    }
    if (token.type === "op" && token.value === "(") {
      const value = parseExpression();
      if (!(peek().type === "op" && peek().value === ")")) {
        throw new Error("Missing )");
      }
      next();
      return value;
    }
    throw new Error("Unexpected token");
  }

  const result = parseExpression();
  if (peek().type !== "eof") throw new Error("Unexpected trailing input");
  if (!Number.isFinite(result)) throw new Error("Result is not finite");
  return result;
}

/* --------------------------------- fetch --------------------------------- */

function isPrivateHost(hostname: string) {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    return true;
  }
  if (host === "::1" || host === "0.0.0.0" || host === "::") return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 0
  );
}

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

async function fetchPage(url: string) {
  const parsed = new URL(url);
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    let current = parsed;
    let response: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      if (isPrivateHost(current.hostname)) {
        throw new Error("Private and local URLs are not allowed");
      }
      response = await fetch(current.toString(), {
        headers: {
          "User-Agent": "Koda/1.0 (+https://github.com/cosscom; agent chat UI)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
        redirect: "manual",
        signal: controller.signal,
        cache: "no-store",
      });
      const location = response.headers.get("location");
      if (
        location &&
        [301, 302, 303, 307, 308].includes(response.status)
      ) {
        current = new URL(location, current);
        if (!/^https?:$/.test(current.protocol)) {
          throw new Error("Redirects must stay on http or https");
        }
        continue;
      }
      break;
    }
    if (!response) throw new Error("Could not fetch that URL");
    if (
      [301, 302, 303, 307, 308].includes(response.status)
    ) {
      throw new Error("Too many redirects");
    }
    const finalUrl = current.toString();
    const contentType = response.headers.get("content-type") ?? "";
    const raw = await response.text();
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`);
    }
    const isHtml = contentType.includes("html") || /^\s*</.test(raw);
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : finalUrl;
    const text = isHtml ? htmlToText(raw) : raw.replace(/\s+\n/g, "\n").trim();
    const links = isHtml
      ? [
          ...raw.matchAll(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi),
        ]
          .slice(0, 12)
          .map((match) => {
            try {
              return {
                title: htmlToText(match[2]).slice(0, 120) || match[1],
                url: new URL(match[1], finalUrl).toString(),
              };
            } catch {
              return null;
            }
          })
          .filter((link): link is { title: string; url: string } => Boolean(link))
      : [];
    return {
      url: finalUrl,
      title: title.slice(0, 200),
      text: text.slice(0, 20_000),
      truncated: text.length > 20_000,
      links,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/* ---------------------------------- DUI ---------------------------------- */

function stringList(value: unknown, max = 16) {
  return Array.isArray(value)
    ? value
        .map((item) => asString(item, 60).trim())
        .filter(Boolean)
        .slice(0, max)
    : [];
}

function asSurfaceId(value: unknown, fallback = "main") {
  const raw = asString(value, 64)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return raw || fallback;
}

function asScope(value: unknown): DuiScopeId | undefined {
  return ["general", "research", "coding", "infrastructure", "planning"].includes(
    String(value),
  )
    ? (String(value) as DuiScopeId)
    : undefined;
}

function asLifecycle(value: unknown): DuiLifecycle {
  return value === "agent" || value === "global" || value === "ephemeral"
    ? value
    : "conversation";
}

function compactUiModelResult(
  document: DuiDocument,
  extra: Record<string, unknown> = {},
) {
  return {
    ok: true,
    surface: document.id,
    components: document.nodes.length,
    tokens: estimateDuiTokens(document),
    ...(document.title ? { title: document.title } : {}),
    ...extra,
  };
}

async function runUiTool(
  args: Record<string, unknown>,
  context: ToolContext,
): Promise<ToolExecution> {
  const rawOp = asString(args.op ?? args.action, 20).toLowerCase();
  const op =
    rawOp ||
    (args.patch
      ? "patch"
      : args.define
        ? "define"
        : args.names
          ? "discover"
          : args.docs
            ? "compose"
            : "show");
  const scope = asScope(args.scope) ?? context.scope;

  if (op === "discover") {
    const names = stringList(args.names);
    if (!names.length) {
      const result: DuiSchemaResult = {
        kind: "dui-schema",
        schemas: [],
        names: componentNames().filter((name) => scopeAllows(scope, name)),
        hint: `${componentCatalog()}\n\nCustom components:\n${DUI_PROGRAM_GUIDE}`,
      };
      return { state: "success", result, modelResult: result };
    }
    const wanted =
      names.includes("all") || names.includes("*")
        ? componentNames()
        : names;
    const discovered = discoverComponents(wanted);
    const result: DuiSchemaResult = {
      kind: "dui-schema",
      schemas: discovered.schemas.filter((entry) =>
        scopeAllows(scope, entry.name),
      ),
      ...(discovered.unknown.length
        ? { warnings: [`Unknown components: ${discovered.unknown.join(", ")}`] }
        : {}),
      ...(discovered.schemas.length === 0
        ? { hint: componentCatalog() }
        : {}),
    };
    return { state: "success", result, modelResult: result };
  }

  if (op === "define") {
    const draft = normalizeDuiDefinition(args.define ?? args);
    const lifecycle = asLifecycle(
      (args.define as Record<string, unknown> | undefined)?.lifecycle ??
        args.lifecycle,
    );
    const owner = context.agentId;
    const library = await listDuiDefinitions({ owner });
    const normalized = normalizeDui(
      {
        nodes: [{ use: draft.definition.name, props: {} }],
        definitions: [
          {
            ...draft.definition,
            ...(draft.rawTemplate !== undefined
              ? { template: draft.rawTemplate }
              : {}),
          },
          ...library,
        ],
        scope,
      },
      { definitions: library, scope },
    );
    const definition: DuiComponentDefinition =
      normalized.document.definitions?.[draft.definition.name] ??
      draft.definition;
    if (definition.mode === "declarative" && !definition.template) {
      throw new Error("The component template has no valid nodes.");
    }
    const saved = await saveDuiDefinition(
      { ...definition, lifecycle: lifecycle !== "conversation" ? lifecycle : undefined },
      {
        scope: lifecycle === "global" ? "global" : lifecycle === "agent" ? "agent" : "conversation",
        owner,
      },
    );
    const warnings = [...draft.warnings, ...normalized.warnings].slice(0, 8);
    const result: DuiDefinitionResult = {
      kind: "dui-definition",
      definition: saved.definition,
      version: saved.version,
      persisted: saved.persisted,
      ...(warnings.length ? { warnings } : {}),
    };
    return {
      state: "success",
      result,
      modelResult: {
        ok: true,
        component: saved.definition.name,
        version: saved.version,
        persisted: saved.persisted,
        ...(warnings.length ? { warnings } : {}),
        use: { use: saved.definition.name, p: {} },
      },
    };
  }

  if (op === "patch" || op === "update") {
    const normalized = normalizeDuiPatches(args.patch ?? args.patches ?? args);
    if (!normalized.patches.length) {
      throw new Error(
        "A patch needs at least one operation: update, set, append, create, replace, remove, or move.",
      );
    }
    const warnings = [...normalized.warnings];
    let base: DuiDocument | undefined;
    if (args.doc || args.document) {
      const normalizedBase = normalizeDui(args.doc ?? args.document, {
        scope,
        surfaceId: asSurfaceId(args.surface),
      });
      base = normalizedBase.document;
      warnings.push(...normalizedBase.warnings);
      const applied = applyDuiPatches(base, normalized.patches);
      warnings.push(...applied.warnings);
    }
    const surfaceId = asSurfaceId(args.surface ?? base?.id, "main");
    const result: DuiToolResult = {
      kind: "dui",
      op: "patch",
      surfaceId,
      patch: normalized.patches,
      ...(base ? { document: base } : {}),
      ...(warnings.length ? { warnings: warnings.slice(0, 10) } : {}),
    };
    return {
      state: "success",
      result,
      modelResult: {
        ok: true,
        surface: surfaceId,
        operation: "patch",
        changes: normalized.patches.length,
        ...(warnings.length ? { warnings: warnings.slice(0, 5) } : {}),
        tokens: estimateDuiTokens(normalized.patches),
      },
    };
  }

  if (op === "compose") {
    const rawDocs = Array.isArray(args.docs)
      ? args.docs
      : Array.isArray(args.parts)
        ? args.parts
        : args.doc
          ? [args.doc]
          : [];
    if (!rawDocs.length) {
      throw new Error("Compose needs at least one document in docs.");
    }
    const warnings: string[] = [];
    const documents: DuiDocument[] = [];
    for (const raw of rawDocs.slice(0, 8)) {
      try {
        const normalized = normalizeDui(raw, { scope });
        documents.push(normalized.document);
        warnings.push(...normalized.warnings);
      } catch (cause) {
        warnings.push(
          cause instanceof Error ? cause.message : "A part could not be composed.",
        );
      }
    }
    if (!documents.length) {
      throw new Error("None of the documents could be composed.");
    }
    const merged = mergeDuiDocuments(documents, {
      id: asSurfaceId(args.surface ?? args.id, "composed"),
      ...(asString(args.title, 180) ? { title: asString(args.title, 180) } : {}),
    });
    warnings.push(...merged.warnings);
    const mergedDocument: DuiDocument = {
      ...merged.document,
      scope: scope ?? "general",
    };
    const result: DuiToolResult = {
      kind: "dui",
      op: "compose",
      surfaceId: mergedDocument.id,
      document: mergedDocument,
      ...(warnings.length ? { warnings: warnings.slice(0, 10) } : {}),
    };
    return {
      state: "success",
      result,
      modelResult: compactUiModelResult(mergedDocument, {
        ...(warnings.length ? { warnings: warnings.slice(0, 5) } : {}),
      }),
    };
  }

  if (op !== "show" && op !== "render" && op !== "") {
    throw new Error(
      `Unknown render_ui operation "${op}". Use show, patch, define, discover, or compose.`,
    );
  }

  const normalized = normalizeDui(args.doc ?? args.document ?? args, {
    scope,
    surfaceId: asSurfaceId(args.surface),
  });
  const result: DuiToolResult = {
    kind: "dui",
    op: "show",
    surfaceId: normalized.document.id,
    document: normalized.document,
    nodeCount: normalized.document.nodes.length,
    ...(normalized.warnings.length
      ? { warnings: normalized.warnings.slice(0, 10) }
      : {}),
  };
  return {
    state: "success",
    result,
    modelResult: compactUiModelResult(normalized.document, {
      ...(normalized.warnings.length
        ? { warnings: normalized.warnings.slice(0, 5) }
        : {}),
    }),
  };
}

/* -------------------------------- executor ------------------------------- */

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  context: ToolContext = {},
): Promise<ToolExecution> {
  switch (name) {
    case "get_current_time": {
      const timezone = asString(args.timezone, 80) || undefined;
      const now = new Date();
      let local = now.toString();
      let zone = "server";
      if (timezone) {
        try {
          local = new Intl.DateTimeFormat("en-US", {
            dateStyle: "full",
            timeStyle: "long",
            timeZone: timezone,
          }).format(now);
          zone = timezone;
        } catch {
          throw new Error(`Unknown timezone: ${timezone}`);
        }
      }
      return {
        state: "success",
        result: {
          iso: now.toISOString(),
          local,
          timezone: zone,
          unix: Math.floor(now.getTime() / 1000),
        },
      };
    }
    case "calculate": {
      const expression = asString(args.expression, 500);
      if (!expression) throw new Error("Expression is required");
      const value = evaluateExpression(expression);
      return {
        state: "success",
        result: {
          expression,
          value,
          formatted: Number.isInteger(value)
            ? String(value)
            : value.toPrecision(12).replace(/\.?0+$/, ""),
        },
      };
    }
    case "search_memories": {
      const result = await searchMemories({
        query: asString(args.query, 300),
        tags: Array.isArray(args.tags)
          ? args.tags.map((tag) => String(tag))
          : [],
        kinds: Array.isArray(args.kinds)
          ? args.kinds.map((kind) => String(kind))
          : [],
        ...(args.scope === "global" || args.scope === "single"
          ? { scope: args.scope }
          : {}),
        // Agents recall global memories plus their own single store.
        ...(context.agentId ? { agentId: context.agentId } : {}),
        limit: clamp(args.limit, 1, 20, 8),
        includeDetails: args.includeDetails !== false,
      });
      return {
        state: "success",
        result: {
          kind: "memories",
          ...result,
        },
      };
    }
    case "save_memory": {
      const scope = args.scope === "single" ? "single" : "global";
      if (scope === "single" && !context.agentId) {
        throw new Error(
          "Single memories belong to an agent. Save it as a global memory instead.",
        );
      }
      const normalized = normalizeMemoryInput({
        title: asString(args.title, 90),
        summary: asString(args.summary, 900) || asString(args.text, 900),
        details: asString(args.details, 8_000),
        text: asString(args.text, 8_000),
        kind: asString(args.kind, 30),
        scope,
        ...(scope === "single" && context.agentId
          ? { ownerId: context.agentId }
          : {}),
        tags: Array.isArray(args.tags)
          ? args.tags.map((tag) => String(tag))
          : [],
        confidence:
          typeof args.confidence === "number" ? args.confidence : undefined,
        source: asString(args.source, 200),
      });
      const memory = await createMemory(normalized);
      await addNotification({
        title: "Memory saved",
        body:
          memory.summary.length > 120
            ? `${memory.summary.slice(0, 117)}…`
            : memory.summary,
        tone: "info",
      });
      return {
        state: "success",
        result: {
          kind: "memory-saved",
          id: memory.id,
          title: memory.title,
          summary: memory.summary,
          details: memory.details,
          text: memory.text,
          memoryKind: memory.kind,
          scope: memory.scope,
          ...(memory.ownerName ? { ownerName: memory.ownerName } : {}),
          tags: memory.tags,
          confidence: memory.confidence,
          ...(memory.source ? { source: memory.source } : {}),
          date: memory.date,
          createdAt: memory.createdAt,
        },
      };
    }
    case "fetch_url": {
      const url = asString(args.url, 2048).trim();
      if (!url) throw new Error("URL is required");
      const page = await fetchPage(url);
      return {
        state: "success",
        result: {
          kind: "sources",
          sources: [
            {
              title: page.title,
              url: page.url,
              snippet: page.text.slice(0, 280),
            },
          ],
          content: page.text,
          truncated: page.truncated,
          links: page.links,
        },
      };
    }
    case "web_search": {
      const query = asString(args.query, 300).trim();
      if (!query) throw new Error("Search query is required");
      const settings = await getSettingsFile();
      const search = await searchWeb({
        query,
        limit: clamp(args.limit, 1, 10, 5),
        provider: settings.app.webSearch.provider,
      });
      const sources = search.results.map((result) => ({
        title: result.title,
        url: result.url,
        snippet: result.snippet,
      }));
      const content = search.results.length
        ? search.results
            .map(
              (result, index) =>
                `[${index + 1}] ${result.title}\n${result.url}\n${result.snippet}`,
            )
            .join("\n\n")
        : "No results found for that query.";
      return {
        state: "success",
        result: {
          kind: "sources",
          sources,
          content,
          engine: search.engine,
          ...(search.fallbackReason
            ? { fallbackReason: search.fallbackReason }
            : {}),
        },
        modelResult: {
          kind: "sources",
          sources: sources.map((source) => ({
            ...source,
            snippet: source.snippet.slice(0, 160),
          })),
          engine: search.engine,
          ...(search.fallbackReason
            ? { note: `Exa unavailable: ${search.fallbackReason}. Used the public fallback.` }
            : {}),
        },
      };
    }
    case "render_table": {
      const columns = Array.isArray(args.columns)
        ? args.columns.map((column) => asString(column, 80)).filter(Boolean)
        : [];
      const rows = Array.isArray(args.rows)
        ? args.rows
            .filter((row): row is unknown[] => Array.isArray(row))
            .slice(0, 50)
            .map((row) =>
              row.slice(0, 8).map((cell) => asString(cell, 500) || "—"),
            )
        : [];
      if (!columns.length || !rows.length) {
        throw new Error("A table needs columns and rows");
      }
      return {
        state: "success",
        result: {
          kind: "table",
          title: asString(args.title, 120) || undefined,
          caption: asString(args.caption, 240) || undefined,
          columns,
          rows,
        },
      };
    }
    case "render_task_list": {
      const tasks: ToolTask[] = Array.isArray(args.tasks)
        ? args.tasks
            .slice(0, 20)
            .map((task, index) => {
              const item = (task ?? {}) as Record<string, unknown>;
              const title = asString(item.title, 160).trim();
              if (!title) return null;
              const status =
                item.status === "done"
                  ? "done"
                  : item.status === "in_progress"
                    ? "in_progress"
                    : "pending";
              return {
                id: `task-${index + 1}`,
                title,
                status,
              } satisfies ToolTask;
            })
            .filter((task): task is ToolTask => Boolean(task))
        : [];
      if (!tasks.length) throw new Error("At least one task is required");
      return {
        state: "success",
        result: {
          kind: "tasks",
          title: asString(args.title, 120) || undefined,
          tasks,
        },
      };
    }
    case "render_ui": {
      return runUiTool(args, context);
    }
    case "use_skill": {
      const id = asString(args.id ?? args.name, 120).trim();
      const skillContext = {
        ...(context.agentId ? { agentId: context.agentId } : {}),
        ...(context.chatPacks ? { chatPacks: context.chatPacks } : {}),
      };
      if (!id) {
        const index = await getSkillIndex(skillContext);
        return { state: "success", result: index, modelResult: index };
      }
      const skill = await loadSkill(id, skillContext);
      // Dreaming treats frequently used skills as proven; track real usage.
      if (skill.source === "app" || skill.source === "agent") {
        await recordSkillUse(skill.id);
      }
      return { state: "success", result: skill, modelResult: skill };
    }
    case "run_code": {
      const language =
        args.language === "node"
          ? "node"
          : args.language === "bash"
            ? "bash"
            : "python";
      const code = asString(args.code, 200_000);
      if (!code.trim()) throw new Error("Code is required");

      const persistent = Boolean(context.agentId);
      const key = context.agentId
        ? workstationKey(context.agentId)
        : runtimeKey(context.chatId ?? context.messageId ?? "adhoc");
      const filename =
        asString(args.filename, 120).trim() ||
        (language === "python"
          ? "main.py"
          : language === "node"
            ? "main.js"
            : "script.sh");
      const timeoutSeconds = clamp(args.timeoutSeconds, 1, 180, 60);

      // Write the code to a file first so line numbers and syntax errors are
      // meaningful, and so state (files) persists across calls.
      const written = await execInContainer({
        key,
        image: context.containerImage,
        persistent,
        command: `mkdir -p /workspace && cat > '/workspace/${filename.replace(/'/g, "'\\''")}'`,
        stdin: code,
        timeoutMs: 15_000,
      });
      if (written.exitCode !== 0) {
        throw new Error(
          `Could not stage the code in the container: ${written.stderr.trim().slice(0, 200)}`,
        );
      }

      const runCommand =
        language === "python"
          ? `python3 '${filename}'`
          : language === "node"
            ? `node '${filename}'`
            : `bash '${filename}'`;

      const result = await execInContainer({
        key,
        image: context.containerImage,
        persistent,
        command: runCommand,
        timeoutMs: timeoutSeconds * 1_000,
      });

      const payload = {
        kind: "execution" as const,
        language,
        code: code.slice(0, 8_000),
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        ...(result.timedOut ? { timedOut: true } : {}),
        durationMs: result.durationMs,
        driver: result.driver,
        image: result.image,
        persistent,
        ...(("stdoutTruncated" in result && result.stdoutTruncated
          ? { stdoutTruncated: true }
          : {}) as Record<string, unknown>),
        ...(("stderrTruncated" in result && result.stderrTruncated
          ? { stderrTruncated: true }
          : {}) as Record<string, unknown>),
      };
      const failed = result.exitCode !== 0;
      return {
        state: "success",
        result: payload,
        modelResult: {
          kind: "execution",
          language,
          exitCode: result.exitCode,
          stdout: result.stdout.slice(0, 6_000),
          stderr: result.stderr.slice(0, 1_500),
          durationMs: result.durationMs,
          ...(result.timedOut ? { timedOut: true } : {}),
          instruction: failed
            ? "The code failed. Read stderr, fix it, and run again."
            : undefined,
        },
      };
    }
    case "push_artifact": {
      const title = asString(args.title, 160).trim();
      if (!title) throw new Error("An artifact needs a title.");
      const kind = asString(args.kind, 20) || "file";
      const workspace = context.workspace?.trim() || "The Place";

      let content = asString(args.content, 400_000);
      let fromContainer = false;
      const path = asString(args.path, 240).trim();
      if (!content && path) {
        const key = context.agentId
          ? workstationKey(context.agentId)
          : runtimeKey(context.chatId ?? context.messageId ?? "adhoc");
        const file = await readFileInContainer({
          key,
          image: context.containerImage,
          persistent: Boolean(context.agentId),
          path,
        });
        content = file.content;
        fromContainer = true;
      }
      if (!content.trim()) {
        throw new Error(
          "The artifact is empty. Pass content, or a path to a file created with run_code.",
        );
      }

      const source = context.agentId
        ? {
            type: "agent" as const,
            id: context.agentId,
            ...(context.agentName ? { name: context.agentName } : {}),
          }
        : context.chatId
          ? { type: "chat" as const, id: context.chatId }
          : { type: "user" as const };

      const artifact = await createArtifact({
        workspace,
        title,
        kind,
        description: asString(args.description, 400) || undefined,
        language: asString(args.language, 40) || undefined,
        content,
        source,
      });
      await notifyArtifactPushed(
        artifact,
        context.agentName ? `${context.agentName} (agent)` : "The chat",
      );

      const payload = {
        kind: "artifact-saved" as const,
        id: artifact.id,
        title: artifact.title,
        artifactKind: artifact.kind,
        ...(artifact.bytes ? { bytes: artifact.bytes } : {}),
        ...(fromContainer ? { fromContainer: true } : {}),
      };
      return {
        state: "success",
        result: payload,
        modelResult: {
          ...payload,
          instruction:
            "The artifact is saved in the user's Artifacts archive. Mention it briefly and move on; do not repeat the full content.",
        },
      };
    }
    case "consult_chief_of_staff": {
      if (!context.agentId) {
        throw new Error("Only agents can consult the Chief of Staff.");
      }
      const topic = asString(args.topic, 120).trim();
      const message = asString(args.message, 900).trim();
      if (!topic || !message) {
        throw new Error("A topic and a message are required.");
      }

      const db = await getDb();
      const senderId = asObjectId(context.agentId);
      const sender = senderId
        ? await db.collection<AgentDoc>("agents").findOne({ _id: senderId })
        : null;
      if (sender?.tags?.includes(CHIEF_OF_STAFF_TAG)) {
        throw new Error(
          "You are the Chief of Staff — address the user directly instead.",
        );
      }
      const chief = await db
        .collection<AgentDoc>("agents")
        .findOne({
          tags: CHIEF_OF_STAFF_TAG,
          ...(senderId ? { _id: { $ne: senderId } } : {}),
        });
      if (!chief) {
        throw new Error(
          "No Chief of Staff is assigned right now. The user can tag one from that agent's settings.",
        );
      }
      const chiefDoc = chief;

      const senderName = sender?.name ?? context.agentName ?? "An agent";
      const now = new Date();
      const note = `[Handoff from ${senderName} · ${topic}]\n${message}`;
      await db.collection<AgentDoc>("agents").updateOne(
        { _id: chiefDoc._id },
        {
          $push: {
            messages: {
              id: crypto.randomUUID(),
              role: "user",
              text: note,
              createdAt: now,
            },
          },
          $set: {
            unread: true,
            message: note.slice(0, 180),
            updatedAt: now,
          },
        },
      );
      await addNotification({
        title: `${chiefDoc.name}: handoff from ${senderName}`,
        body: topic.length > 120 ? `${topic.slice(0, 117)}…` : topic,
        tone: "info",
      });

      const payload = {
        kind: "chief-message" as const,
        chiefName: chiefDoc.name,
        topic,
        delivered: true,
      };
      return {
        state: "success",
        result: payload,
        modelResult: {
          ...payload,
          instruction: `The note is in ${chiefDoc.name}'s chat. Tell the user it was delivered and continue your own part of the work.`,
        },
      };
    }
    case "message_agent": {
      if (!context.agentId) {
        throw new Error("Only agents can message other agents.");
      }
      const to = asString(args.to, 80).trim();
      const topic = asString(args.topic, 120).trim();
      const message = asString(args.message, 4_000).trim();
      if (!to || !message) {
        throw new Error("A recipient (to) and a message are required.");
      }
      const awaitReply = args.awaitReply !== false;

      const db = await getDb();
      const senderId = asObjectId(context.agentId);
      const sender = senderId
        ? await db.collection<AgentDoc>("agents").findOne({ _id: senderId })
        : null;
      if (!sender) throw new Error("The sending agent could not be found.");

      // Resolve the recipient by id or by (case-insensitive) name.
      const allAgents = await db
        .collection<AgentDoc>("agents")
        .find({})
        .limit(100)
        .toArray();
      const recipient = allAgents.find(
        (agent) =>
          agent._id.toString() === to ||
          agent.name.toLowerCase() === to.toLowerCase(),
      );
      if (!recipient) {
        const names = allAgents
          .filter((agent) => !agent._id.equals(sender._id))
          .map((agent) => agent.name);
        throw new Error(
          `No agent named “${to}”.${
            names.length ? ` Teammates: ${names.join(", ")}.` : ""
          }`,
        );
      }
      if (recipient._id.equals(sender._id)) {
        throw new Error("You can't message yourself.");
      }

      const now = new Date();
      const note = `[From ${sender.name}${topic ? ` · ${topic}` : ""}]\n${message}`;
      await db.collection<AgentDoc>("agents").updateOne(
        { _id: recipient._id },
        {
          $push: {
            messages: {
              id: crypto.randomUUID(),
              role: "user",
              text: note,
              createdAt: now,
            },
          },
          $set: {
            unread: true,
            message: note.slice(0, 180),
            updatedAt: now,
          },
        },
      );

      const base = {
        kind: "agent-message" as const,
        to: recipient.name,
        ...(topic ? { topic } : {}),
        delivered: true,
      };

      if (!awaitReply) {
        await addNotification({
          title: `${sender.name} → ${recipient.name}`,
          body: topic.length > 120 ? `${topic.slice(0, 117)}…` : topic || "direct message",
          tone: "info",
        });
        return {
          state: "success",
          result: base,
          modelResult: {
            ...base,
            instruction: `The note is in ${recipient.name}'s chat. Continue with your own work.`,
          },
        };
      }

      // The teammate answers inline: one tool-less turn in their own persona.
      // No tools means no recursion — an auto-reply can never spawn another
      // auto-reply. If the reply fails, the delivery still stands.
      try {
        const { buildSystemPrompt, resolveSelection } = await import(
          "@/lib/ai/stream-route"
        );
        const settings = await getSettingsFile();
        const selection = await resolveSelection({
          providerId: recipient.providerId,
          model: recipient.model,
          effort: recipient.effort,
          temperature: recipient.temperature,
        });
        const persona = await buildSystemPrompt({
          file: settings,
          agent: {
            name: recipient.name,
            role: recipient.role,
            systemPrompt: recipient.systemPrompt,
            learnedInstructions: recipient.learnedInstructions,
          },
        });
        const system = `${persona}

You are replying to a direct message from ${sender.name}, the user's ${sender.role.toLowerCase()}. Your reply is returned to them verbatim. Be direct, useful, and under 200 words. This reply cannot use tools — if the request needs tools or the user's decision, say exactly what should happen next instead.`;
        const tail = (recipient.messages ?? [])
          .slice(-12)
          .map((entry) => ({
            role: entry.role,
            content: (entry.text ?? "").slice(0, 2_000),
          }));
        const reply = await modelComplete({
          provider: selection.provider,
          model: selection.model,
          system,
          messages: [...tail, { role: "user", content: note }],
          temperature: selection.temperature,
          maxTokens: 1_200,
          signal: AbortSignal.timeout(120_000),
        });

        await db.collection<AgentDoc>("agents").updateOne(
          { _id: recipient._id },
          {
            $push: {
              messages: {
                id: crypto.randomUUID(),
                role: "assistant",
                text: reply,
                createdAt: new Date(),
                providerId: selection.provider.definition.id,
                model: selection.model,
                status: "complete" as const,
              },
            },
            $set: {
              message: (reply || "New reply").slice(0, 180),
              updatedAt: new Date(),
            },
          },
        );
        await addNotification({
          title: `${sender.name} → ${recipient.name}`,
          body: reply
            ? `${recipient.name} replied · ${topic.length > 90 ? `${topic.slice(0, 87)}…` : topic || "direct message"}`
            : "direct message",
          tone: "info",
        });

        const payload = {
          ...base,
          reply: reply.slice(0, 6_000),
        };
        return {
          state: "success",
          result: payload,
          modelResult: {
            ...payload,
            reply: reply.slice(0, 4_000),
            instruction: `This is ${recipient.name}'s reply to your message. Use it as their answer; you can message them again with follow-ups.`,
          },
        };
      } catch (cause) {
        const replyError =
          cause instanceof Error
            ? cause.message
            : `${recipient.name} could not reply.`;
        return {
          state: "success",
          result: { ...base, replyError },
          modelResult: {
            ...base,
            replyError,
            instruction: `The message was delivered to ${recipient.name}, but they could not reply. Tell the user, and suggest opening ${recipient.name}'s chat directly.`,
          },
        };
      }
    }
    case "create_agent": {
      if (!context.agentTags?.includes(CHIEF_OF_STAFF_TAG)) {
        throw new Error(
          "Only the Chief of Staff can create new agents. Ask the user to promote a Chief or create the agent themselves.",
        );
      }
      const role = asString(args.role, 80).trim();
      const name = asString(args.name, 80).trim();
      if (!role || !name) throw new Error("Role and name are required.");
      const agent = await createAgentRecord({
        role,
        name,
        message: asString(args.message, 2000),
      });
      await addNotification({
        title: `${agent.name} joined the team`,
        body: `${context.agentName ?? "The Chief of Staff"} hired ${agent.name} as ${agent.role}.`,
        tone: "success",
      });
      return {
        state: "success",
        result: {
          kind: "agent-created",
          id: agent.id,
          name: agent.name,
          role: agent.role,
        },
        modelResult: {
          kind: "agent-created",
          id: agent.id,
          name: agent.name,
          role: agent.role,
          note: `${agent.name} is now a workspace agent with their own chat. Tell the user what role they own and that they can open the new agent from the sidebar.`,
        },
      };
    }
    case "manage_schedules": {
      if (!context.agentId) {
        throw new Error(
          "Schedules belong to agents. Open Workflows to create one for an agent.",
        );
      }
      const op = (asString(args.op, 20).trim() || "list").toLowerCase();
      const db = await getDb();

      if (op === "list") {
        const workflows = (await listWorkflows()).filter(
          (workflow) =>
            workflow.agentId === context.agentId ||
            workflow.createdBy === "agent",
        );
        const view = workflows.slice(0, 24).map((workflow) => ({
          id: workflow.id,
          name: workflow.name,
          agent: workflow.agentName,
          cadence: cadenceLabel(workflow.cadence, workflow.everyMinutes),
          nextRunAt: workflow.nextRunAt,
          enabled: workflow.enabled,
          lastStatus: workflow.lastStatus,
          lastSummary: workflow.lastSummary.slice(0, 160),
        }));
        return {
          state: "success",
          result: { kind: "workflow-list", workflows: view },
          modelResult: { kind: "workflow-list", workflows: view },
        };
      }

      if (op === "create") {
        const senderId = asObjectId(context.agentId);
        const sender = senderId
          ? await db.collection<AgentDoc>("agents").findOne({ _id: senderId })
          : null;
        if (!sender) throw new Error("The scheduling agent could not be found.");
        const targetName = asString(args.agent, 80).trim();
        const target = targetName
          ? await findAgentByIdOrName(targetName)
          : null;
        if (targetName && !target) {
          throw new Error(`No agent named “${targetName}”.`);
        }
        const workflow = await createAgentWorkflow({
          agent: sender,
          targetAgent: target ?? undefined,
          name: args.name,
          instructions: args.instructions,
          cadence: args.cadence,
          everyMinutes: args.everyMinutes,
          runAt: args.runAt,
        });
        const result = {
          kind: "workflow" as const,
          id: workflow.id,
          name: workflow.name,
          agent: workflow.agentName,
          cadence: cadenceLabel(workflow.cadence, workflow.everyMinutes),
          nextRunAt: workflow.nextRunAt,
        };
        return {
          state: "success",
          result,
          modelResult: {
            ...result,
            instruction:
              "The schedule is active and runs as a real agent turn. Tell the user when it starts and what it will do.",
          },
        };
      }

      const id = asString(args.id, 80).trim();
      if (!id) throw new Error("A schedule id is required.");
      const objectId = workflowObjectId(id);
      const doc = objectId
        ? await db.collection<WorkflowDoc>("workflows").findOne({ _id: objectId })
        : null;
      if (!doc) throw new Error("That schedule does not exist.");
      const owns =
        doc.createdByAgentId?.toString() === context.agentId ||
        doc.agentId.toString() === context.agentId;
      if (!owns) {
        throw new Error(
          "That schedule belongs to another agent or directly to the user. Ask them to change it.",
        );
      }

      if (op === "cancel") {
        await deleteWorkflow(id);
        return {
          state: "success",
          result: { kind: "workflow", id, name: doc.name, cancelled: true },
        };
      }
      if (op === "pause" || op === "resume") {
        const updated = await setWorkflowEnabled(id, op === "resume");
        const result = {
          kind: "workflow" as const,
          id,
          name: doc.name,
          enabled: updated?.enabled ?? op === "resume",
        };
        return { state: "success", result };
      }
      throw new Error("Unknown schedule action. Use create, list, pause, resume, or cancel.");
    }
    case "stand_down": {
      if (context.mode !== "lifetime") {
        throw new Error("stand_down is only available on lifetime shifts.");
      }
      return {
        state: "success",
        result: {
          kind: "stand-down",
          reason: asString(args.reason, 300).trim() || "Nothing needs doing.",
        },
      };
    }
    case "propose_file_change": {
      const path = asString(args.path, 240).trim();
      const diff = asString(args.diff, 60_000).trim();
      if (!path || !diff) throw new Error("Path and diff are required");
      return {
        state: "pending-approval",
        approvalMessage: "Apply this proposed file change?",
        result: {
          kind: "diff",
          path,
          summary: asString(args.summary, 240) || undefined,
          diff,
          approval: { status: "pending" },
        },
      };
    }
    case "close_chat": {
      if (!context.chatId) {
        throw new Error("close_chat is only available in a chat conversation.");
      }
      const reason = asString(args.reason, 400).trim();
      if (!reason) throw new Error("A reason is required");
      const numeric = typeof args.confidence === "number"
        ? args.confidence
        : Number(args.confidence);
      const confidence = Number.isFinite(numeric)
        ? Math.round(Math.min(1, Math.max(0, numeric)) * 100) / 100
        : 0;
      const risk = CHAT_RISK_KINDS.includes(args.risk as ChatRisk)
        ? (args.risk as ChatRisk)
        : undefined;
      const closed = confidence >= CHAT_CLOSE_CONFIDENCE;
      const payload = {
        kind: "chat-closed" as const,
        closed,
        reason,
        confidence,
        threshold: CHAT_CLOSE_CONFIDENCE,
        ...(risk ? { risk } : {}),
      };

      if (closed) {
        const chatId = asObjectId(context.chatId);
        if (!chatId) throw new Error("Chat not found");
        const now = new Date();
        const db = await getDb();
        const result = await db.collection<ChatDoc>("chats").updateOne(
          { _id: chatId },
          {
            $set: {
              closedAt: now,
              closedReason: reason,
              closedConfidence: confidence,
              ...(risk ? { closedRisk: risk } : {}),
              closedBy: "ai",
              updatedAt: now,
            },
          },
        );
        if (!result.matchedCount) throw new Error("Chat not found");
        await addNotification({
          title: "Chat closed automatically",
          body: reason.length > 120 ? `${reason.slice(0, 117)}…` : reason,
          tone: "warning",
        });
      }

      return {
        state: "success",
        result: payload,
        modelResult: {
          ...payload,
          instruction: closed
            ? "The chat is now closed and no longer accepts messages. Give a brief final explanation of the risk and tell the user they can reopen the chat. Do not ask questions."
            : "The chat stays open because confidence was below the threshold. Warn the user about the risk instead of closing.",
        },
        chatClosed: payload,
      };
    }
    default: {
      if (name.startsWith("mcp_")) {
        const call = await callMcpTool(name, args);
        const payload = {
          kind: "mcp" as const,
          server: call.serverName,
          ...(call.isError ? { isError: true } : {}),
          text: call.text,
        };
        return {
          state: "success",
          result: { ...payload, raw: call.raw },
          modelResult: {
            ...payload,
            text: call.text.slice(0, 12_000),
            instruction: call.isError
              ? "The MCP tool reported an error. Adjust the arguments or continue without it."
              : undefined,
          },
        };
      }
      throw new Error(`Unknown tool: ${name}`);
    }
  }
}

/** Executes a deferred approval tool and records its side effect. */
export async function decideApproval(
  part: ToolPart,
  decision: "approved" | "rejected",
  context: { chatId?: string; messageId?: string; agentId?: string },
): Promise<ToolPart> {
  if (part.state !== "pending-approval") return part;
  const now = new Date().toISOString();
  const currentResult =
    part.result && typeof part.result === "object"
      ? (part.result as Record<string, unknown>)
      : {};
  const nextResult: Record<string, unknown> = {
    ...currentResult,
    approval: { status: decision, decidedAt: now },
  };

  if (decision === "approved") {
    if (part.name === "save_memory") {
      const memory = await createMemory({
        title: asString(currentResult.title, 90),
        summary: asString(currentResult.summary, 900),
        details: asString(currentResult.details, 8_000),
        text: asString(currentResult.text, 8_000),
        kind: asString(currentResult.memoryKind, 30),
        tags: Array.isArray(currentResult.tags)
          ? currentResult.tags.map((tag) => String(tag))
          : [],
        confidence:
          typeof currentResult.confidence === "number"
            ? currentResult.confidence
            : undefined,
        source: asString(currentResult.source, 200),
      });
      nextResult.memoryId = memory.id;
      await addNotification({
        title: "Memory saved",
        body: memory.summary.length > 120
          ? `${memory.summary.slice(0, 117)}…`
          : memory.summary,
        tone: "info",
      });
    }
    if (part.name === "propose_file_change") {
      const db = await getDb();
      const inserted = await db.collection("proposals").insertOne({
        path: asString(currentResult.path, 240),
        summary: asString(currentResult.summary, 240),
        diff: asString(currentResult.diff, 60_000),
        status: "approved",
        chatId: context.chatId,
        messageId: context.messageId,
        agentId: context.agentId,
        createdAt: new Date(),
      });
      nextResult.proposalId = String(inserted.insertedId);
      await addNotification({
        title: "File change approved",
        body: `${asString(currentResult.path, 240)} is ready for review.`,
        tone: "success",
      });
    }
  } else if (part.name === "propose_file_change") {
    const db = await getDb();
    await db.collection("proposals").insertOne({
      path: asString(currentResult.path, 240),
      summary: asString(currentResult.summary, 240),
      diff: asString(currentResult.diff, 60_000),
      status: "rejected",
      chatId: context.chatId,
      messageId: context.messageId,
      agentId: context.agentId,
      createdAt: new Date(),
    });
  }

  return {
    ...part,
    state: decision,
    result: nextResult,
    endedAt: now,
  };
}
