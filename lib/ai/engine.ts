import type {
  Attachment,
  ChatStreamEvent,
  MessagePart,
  ReasoningEffort,
  ReasoningPart,
  TextPart,
  TokenUsage,
  ToolPart,
} from "@/lib/ai/types";
import type { ResolvedProvider } from "@/lib/ai/providers";
import { DUI_SYSTEM_PROMPT, DUI_TOOL_NAME } from "@/lib/dui/prompt";
import { reasoningProfile } from "@/lib/ai/reasoning";
import { compactToolArgs, compactToolResult } from "@/lib/ai/history-compact";
import { SKILL_SYSTEM_PROMPT } from "@/lib/skills";
import {
  anthropicTools,
  CHAT_CLOSE_CONFIDENCE,
  executeTool,
  openAiTools,
  type ToolContext,
  type ToolDefinition,
  type ToolExecution,
} from "@/lib/ai/tools";

export type EngineMessage = {
  role: "user" | "assistant";
  text: string;
  parts?: MessagePart[];
  attachments?: Attachment[];
};

export type RunChatInput = {
  messages: EngineMessage[];
  provider: ResolvedProvider;
  model: string;
  effort: ReasoningEffort;
  temperature: number;
  systemPrompt: string;
  /** @deprecated Tools are always offered; kept for older callers. */
  toolsEnabled?: boolean;
  toolPermissions: Record<string, boolean>;
  /** Dynamic tools (MCP) beyond the static catalog. */
  extraToolDefinitions?: ToolDefinition[];
  signal: AbortSignal;
  toolContext?: ToolContext;
  /** Optional ceiling for background turns; chats keep the safety limit. */
  maxRounds?: number;
  /** Extra context lines appended to the system prompt (workstation, chief). */
  contextInstructions?: string;
  onEvent: (event: ChatStreamEvent) => void;
};

export type RunChatResult = {
  parts: MessagePart[];
  text: string;
  usage: TokenUsage;
  status: "complete" | "stopped" | "error";
  error?: string;
  notices: string[];
};

type UserTurn = {
  role: "user";
  text: string;
  attachments?: Attachment[];
  /** Replayed from an earlier turn, so bulky payloads get tighter caps. */
  history?: boolean;
};

type AssistantTurn = {
  role: "assistant";
  parts: MessagePart[];
  history?: boolean;
};

type ToolTurn = {
  role: "tool";
  results: Array<{
    id: string;
    name: string;
    result: unknown;
    error?: string;
  }>;
  history?: boolean;
};

type Turn = UserTurn | AssistantTurn | ToolTurn;

type ToolCall = {
  id: string;
  name: string;
  arguments: string;
};

type RoundResult = {
  text: string;
  reasoning: string;
  reasoningSignature?: string;
  toolCalls: ToolCall[];
  usage: TokenUsage;
  finishReason?: string;
};

/**
 * Tool rounds are model-paced: the loop runs until the model answers without
 * calling a tool. This ceiling only exists so a misbehaving provider cannot
 * spin forever; in practice it is high enough to be invisible.
 */
const TOOL_ROUND_SAFETY_LIMIT = 1_000;
const MAX_TOOL_RESULT_CHARS = 16_000;

/**
 * DUI results hold the full document for the renderer. The model only needs a
 * compact acknowledgement, which keeps multi-step UI work token-efficient.
 */
function compactToolResultForModel(
  name: string,
  result: unknown,
  history = false,
): unknown {
  if (name === "use_skill") {
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return result;
    }
    const record = result as Record<string, unknown>;
    if (record.kind === "skill-index") {
      return {
        ok: true,
        skills: Array.isArray(record.skills) ? record.skills.length : 0,
      };
    }
    if (record.kind === "skill") {
      return {
        ok: true,
        skill: record.id,
        name: record.name,
        note: "Reload the skill if you need the full instructions again.",
      };
    }
    return { ok: true };
  }
  if (name !== "render_ui") return result;
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return result;
  }
  const record = result as Record<string, unknown>;
  if (record.kind === "dui") {
    const document =
      record.document && typeof record.document === "object"
        ? (record.document as Record<string, unknown>)
        : null;
    const nodes = Array.isArray(document?.nodes) ? document.nodes.length : 0;
    return {
      ok: true,
      surface: record.surfaceId,
      op: record.op,
      components: nodes || (Array.isArray(record.patch) ? record.patch.length : 0),
      ...(Array.isArray(record.warnings) && record.warnings.length
        ? { warnings: record.warnings.slice(0, 5) }
        : {}),
    };
  }
  if (record.kind === "dui-definition") {
    return {
      ok: true,
      component: record.definition
        ? (record.definition as Record<string, unknown>).name
        : undefined,
      version: record.version,
      persisted: record.persisted,
      ...(Array.isArray(record.warnings) ? { warnings: record.warnings.slice(0, 5) } : {}),
    };
  }
  if (record.kind === "dui-schema") {
    if (!history) return result;
    // Schemas are reference material, not conversation state.
    return {
      ok: true,
      components: Array.isArray(record.schemas)
        ? record.schemas.length
        : Array.isArray(record.names)
          ? record.names.length
          : undefined,
      note: 'Component schemas from an earlier turn are omitted. Call render_ui({op:"discover"}) again if you need them.',
    };
  }
  return result;
}

function isToolPart(part: MessagePart): part is ToolPart {
  return part.type === "tool";
}

const MAX_HISTORY_RESULT_CHARS = 6_000;

function toolResultContent(
  result: unknown,
  error?: string,
  name?: string,
  history = false,
) {
  const limit =
    name === "use_skill"
      ? 40_000
      : history
        ? MAX_HISTORY_RESULT_CHARS
        : MAX_TOOL_RESULT_CHARS;
  if (error) return JSON.stringify({ error }).slice(0, limit);
  try {
    const value = JSON.stringify(result);
    if (value.length <= limit) return value;
    return `${value.slice(0, limit)}… [truncated]`;
  } catch {
    return String(result).slice(0, limit);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Tool-call arguments are replayed to the provider on every later round. For
 * DUI, the document is large but the model only needs stable ids for patches.
 */
function compactToolArgsForModel(
  name: string,
  args: Record<string, unknown>,
  history = false,
): Record<string, unknown> {
  if (name !== "render_ui") return args;
  const op = typeof args.op === "string" ? args.op : "";
  const defineArg = asRecord(args.define);
  if (op === "define" || (!op && args.define)) {
    const component =
      typeof args.component === "string"
        ? args.component
        : typeof defineArg.component === "string"
          ? defineArg.component
          : undefined;
    return {
      op: "define",
      ...(component ? { component } : {}),
      ...(typeof args.mode === "string" ? { mode: args.mode } : {}),
      ...(history
        ? { note: "Definition body was applied in an earlier turn and is omitted from replay." }
        : {
            ...(typeof args.code === "string"
              ? { code: args.code.slice(0, 4_000) }
              : {}),
            ...(args.template !== undefined ? { template: args.template } : {}),
          }),
    };
  }
  if (op === "patch" || op === "update" || (!op && (args.patch || args.patches))) {
    if (!history) return args;
    // A patch may embed the full base document; the patch ops are enough.
    return {
      op: op || "patch",
      ...(typeof args.surface === "string" ? { surface: args.surface } : {}),
      ...(args.patch !== undefined ? { patch: args.patch } : {}),
      ...(args.patches !== undefined ? { patches: args.patches } : {}),
    };
  }
  if (op === "show" || op === "render" || (!op && args.doc)) {
    const doc = asRecord(args.doc ?? args.document ?? args);
    const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
    return {
      op: op || "show",
      ...(typeof args.surface === "string"
        ? { surface: args.surface }
        : typeof doc.id === "string"
          ? { surface: doc.id }
          : {}),
      ...(typeof doc.title === "string" ? { title: doc.title } : {}),
      nodes: nodes.slice(0, 40).map((raw) => {
        const node = asRecord(raw);
        return {
          id: node.id,
          t: node.t ?? node.type,
          ...(node.use ? { use: node.use } : {}),
        };
      }),
      ...(Object.keys(asRecord(doc.actions)).length
        ? { actions: Object.keys(asRecord(doc.actions)).slice(0, 16) }
        : {}),
    };
  }
  if (op === "compose") {
    const docs = Array.isArray(args.docs) ? args.docs : [];
    return {
      op,
      ...(typeof args.surface === "string" ? { surface: args.surface } : {}),
      parts: docs.slice(0, 8).map((raw) => {
        const doc = asRecord(raw);
        return {
          id: doc.id,
          nodes: Array.isArray(doc.nodes) ? doc.nodes.length : 0,
        };
      }),
    };
  }
  return args;
}

function modelToolResult(name: string, result: unknown, history: boolean) {
  // DUI and skill payloads have purpose-built model-facing acknowledgements.
  if (name === "render_ui" || name === "use_skill") {
    return compactToolResultForModel(name, result, history);
  }
  return compactToolResult(name, result, { history });
}

function modelToolArgs(
  name: string,
  args: Record<string, unknown>,
  history: boolean,
) {
  if (name === "render_ui")
    return compactToolArgsForModel(name, args, history);
  return compactToolArgs(name, args, { history });
}

const MAX_HISTORY_TEXT_CHARS = 8_000;

/**
 * Very long pasted messages are replayed on every request. Past turns keep
 * their opening section (enough to stay on topic) instead of the full dump;
 * the newest user message is always passed through untouched.
 */
function historyText(text: string) {
  if (text.length <= MAX_HISTORY_TEXT_CHARS) return text;
  return `${text.slice(0, MAX_HISTORY_TEXT_CHARS)}\n… [long message truncated in history]`;
}

function partsToTurns(messages: EngineMessage[]): Turn[] {
  const turns: Turn[] = [];
  const lastUserIndex = messages.reduce(
    (latest, message, index) => (message.role === "user" ? index : latest),
    messages.length - 1,
  );
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    const history = index < lastUserIndex;
    if (message.role === "user") {
      turns.push({
        role: "user",
        text: history ? historyText(message.text) : message.text,
        attachments: message.attachments,
        history,
      });
      continue;
    }
    const parts = message.parts?.length
      ? message.parts
      : message.text
        ? ([{ type: "text", text: message.text }] satisfies TextPart[])
        : [];
    let current: MessagePart[] = [];
    let hasTool = false;

    const flush = () => {
      if (!current.length) return;
      const round = current;
      turns.push({ role: "assistant", parts: round, history });
      const tools = round.filter(isToolPart);
      if (tools.length) {
        turns.push({
          role: "tool",
          results: tools.map((tool) => ({
            id: tool.id,
            name: tool.name,
            result: modelToolResult(tool.name, tool.result, history),
            error: tool.error,
          })),
          history,
        });
      }
      current = [];
      hasTool = false;
    };

    for (const part of parts) {
      if (part.type === "tool") {
        current.push(part);
        hasTool = true;
      } else if (part.type === "text") {
        if (hasTool && part.text.trim()) flush();
        current.push(
          history && part.text.length > MAX_HISTORY_TEXT_CHARS
            ? { ...part, text: historyText(part.text) }
            : part,
        );
      }
      // Reasoning from past turns is display-only for the model: replaying it
      // costs tokens without improving the answer, so it is dropped here.
    }
    flush();
  }
  return turns;
}

const MAX_HISTORY_ATTACHMENT_CHARS = 4_000;

function textAttachments(
  attachments: Attachment[] | undefined,
  history = false,
) {
  if (!attachments?.length) return "";
  return attachments
    .filter((attachment) => attachment.kind === "text" && attachment.text)
    .map((attachment) => {
      const raw = attachment.text ?? "";
      const text =
        history && raw.length > MAX_HISTORY_ATTACHMENT_CHARS
          ? `${raw.slice(0, MAX_HISTORY_ATTACHMENT_CHARS)}\n… [attachment truncated in history]`
          : raw;
      return `\n\n<attachment name="${attachment.name}">\n${text}\n</attachment>`;
    })
    .join("");
}

function imageAttachments(attachments: Attachment[] | undefined) {
  return (attachments ?? []).filter(
    (attachment) => attachment.kind === "image" && attachment.dataUrl,
  );
}

function buildOpenAiMessages(system: string, turns: Turn[]) {
  const messages: Array<Record<string, unknown>> = [];
  if (system.trim()) {
    messages.push({ role: "system", content: system });
  }
  for (const turn of turns) {
    if (turn.role === "user") {
      const images = imageAttachments(turn.attachments);
      const text = turn.text + textAttachments(turn.attachments, turn.history);
      if (images.length) {
        messages.push({
          role: "user",
          content: [
            { type: "text", text },
            ...images.map((image) => ({
              type: "image_url",
              image_url: { url: image.dataUrl },
            })),
          ],
        });
      } else {
        messages.push({ role: "user", content: text });
      }
      continue;
    }
    if (turn.role === "assistant") {
      const text = turn.parts
        .filter((part): part is TextPart => part.type === "text")
        .map((part) => part.text)
        .join("");
      const tools = turn.parts.filter(isToolPart);
      if (!text && !tools.length) continue;
      messages.push({
        role: "assistant",
        content: text || null,
        ...(tools.length
          ? {
              tool_calls: tools.map((tool) => ({
                id: tool.id,
                type: "function",
                function: {
                  name: tool.name,
                  arguments: JSON.stringify(
                    modelToolArgs(tool.name, tool.args ?? {}, Boolean(turn.history)),
                  ),
                },
              })),
            }
          : {}),
      });
      continue;
    }
    for (const result of turn.results) {
      messages.push({
        role: "tool",
        tool_call_id: result.id,
        content: toolResultContent(
          result.result,
          result.error,
          result.name,
          Boolean(turn.history),
        ),
      });
    }
  }
  return messages;
}

function dataUrlParts(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mediaType: match[1], data: match[2] };
}

function buildAnthropicMessages(turns: Turn[]) {
  const messages: Array<{ role: "user" | "assistant"; content: unknown[] }> = [];
  for (const turn of turns) {
    if (turn.role === "user") {
      const content: unknown[] = [
        {
          type: "text",
          text: turn.text + textAttachments(turn.attachments, turn.history),
        },
      ];
      for (const image of imageAttachments(turn.attachments)) {
        const parsed = image.dataUrl ? dataUrlParts(image.dataUrl) : null;
        if (!parsed) continue;
        content.push({
          type: "image",
          source: {
            type: "base64",
            media_type: parsed.mediaType,
            data: parsed.data,
          },
        });
      }
      messages.push({ role: "user", content });
      continue;
    }
    if (turn.role === "assistant") {
      const content: unknown[] = [];
      for (const part of turn.parts) {
        if (part.type === "reasoning" && part.signature) {
          content.push({
            type: "thinking",
            thinking: part.text,
            signature: part.signature,
          });
        }
      }
      const text = turn.parts
        .filter((part): part is TextPart => part.type === "text")
        .map((part) => part.text)
        .join("");
      if (text) content.push({ type: "text", text });
      for (const tool of turn.parts.filter(isToolPart)) {
        content.push({
          type: "tool_use",
          id: tool.id,
          name: tool.name,
          input: modelToolArgs(tool.name, tool.args ?? {}, Boolean(turn.history)),
        });
      }
      if (content.length) messages.push({ role: "assistant", content });
      continue;
    }
    const content = turn.results.map((result) => ({
      type: "tool_result",
      tool_use_id: result.id,
      content: toolResultContent(
        result.result,
        result.error,
        result.name,
        Boolean(turn.history),
      ),
      ...(result.error ? { is_error: true } : {}),
    }));
    if (content.length) messages.push({ role: "user", content });
  }
  return messages;
}

function extractErrorBody(body: string) {
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
    if (parsed.message) return parsed.message;
  } catch {
    // Fall through to plain text.
  }
  return body.trim().slice(0, 500);
}

function friendlyError(
  provider: ResolvedProvider,
  status: number,
  body: string,
) {
  const detail = extractErrorBody(body) || `HTTP ${status}`;
  if (status === 401 || status === 403) {
    return `${provider.definition.name} rejected the API key. Add a valid key in Settings → Providers. (${detail})`;
  }
  if (status === 404) {
    return `${provider.definition.name} could not find that endpoint or model. Check the base URL and model in Settings → Providers. (${detail})`;
  }
  if (status === 429) {
    return `${provider.definition.name} rate-limited the request. Wait a moment and try again. (${detail})`;
  }
  if (status >= 500) {
    return `${provider.definition.name} had a server error. Try again, or switch models. (${detail})`;
  }
  return `${provider.definition.name} request failed (${status}): ${detail}`;
}

async function readSse(
  response: Response,
  signal: AbortSignal,
  onEvent: (event: string, data: string) => void,
) {
  if (!response.body) throw new Error("The provider returned an empty stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "";
  let dataLines: string[] = [];

  const dispatch = () => {
    if (!dataLines.length) return;
    const data = dataLines.join("\n");
    dataLines = [];
    const name = eventName || "message";
    eventName = "";
    onEvent(name, data);
  };

  try {
    while (true) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let lineBreak = buffer.indexOf("\n");
      while (lineBreak >= 0) {
        const rawLine = buffer.slice(0, lineBreak);
        buffer = buffer.slice(lineBreak + 1);
        const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
        if (line === "") {
          dispatch();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        } else if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith(":")) {
          // Comment / keepalive.
        } else if (line.startsWith("{")) {
          // Some proxies emit bare JSON lines.
          dataLines.push(line);
        }
        lineBreak = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const line = buffer.trim();
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      else if (line.startsWith("{")) dataLines.push(line);
    }
    dispatch();
  } finally {
    reader.releaseLock();
  }
}

function numberOrUndefined(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function parseUsage(value: unknown): TokenUsage | undefined {
  if (!value || typeof value !== "object") return undefined;
  const usage = value as Record<string, unknown>;
  const prompt = numberOrUndefined(usage.prompt_tokens ?? usage.input_tokens);
  const completion = numberOrUndefined(
    usage.completion_tokens ?? usage.output_tokens,
  );
  const total = numberOrUndefined(usage.total_tokens);
  const details = usage.completion_tokens_details as
    | Record<string, unknown>
    | undefined;
  const reasoning = numberOrUndefined(details?.reasoning_tokens);
  if (
    prompt === undefined &&
    completion === undefined &&
    total === undefined &&
    reasoning === undefined
  ) {
    return undefined;
  }
  return {
    inputTokens: prompt,
    outputTokens: completion,
    totalTokens: total ?? (prompt !== undefined && completion !== undefined ? prompt + completion : undefined),
    reasoningTokens: reasoning,
  };
}

function mergeUsage(total: TokenUsage, next: TokenUsage | undefined) {
  if (!next) return total;
  return {
    inputTokens: (total.inputTokens ?? 0) + (next.inputTokens ?? 0) || undefined,
    outputTokens:
      (total.outputTokens ?? 0) + (next.outputTokens ?? 0) || undefined,
    totalTokens: (total.totalTokens ?? 0) + (next.totalTokens ?? 0) || undefined,
    reasoningTokens:
      (total.reasoningTokens ?? 0) + (next.reasoningTokens ?? 0) || undefined,
  };
}

async function streamOpenAiRound(input: {
  provider: ResolvedProvider;
  model: string;
  messages: Array<Record<string, unknown>>;
  tools: ReturnType<typeof openAiTools>;
  effort: ReasoningEffort;
  temperature: number;
  signal: AbortSignal;
  onText: (delta: string) => void;
  onReasoning: (delta: string) => void;
  notices: string[];
}): Promise<RoundResult> {
  const {
    provider,
    model,
    messages,
    tools,
    effort,
    temperature,
    signal,
    onText,
    onReasoning,
    notices,
  } = input;
  let includeUsage = true;
  let includeReasoning =
    effort !== "off" &&
    reasoningProfile(provider.definition.kind, model, provider.definition.local)
      .mode === "effort";
  let includeTools = tools.length > 0;
  let includeTemperature = Number.isFinite(temperature);

  for (let attempt = 0; attempt < 5; attempt++) {
    const body: Record<string, unknown> = {
      model,
      messages,
      stream: true,
    };
    if (includeUsage) body.stream_options = { include_usage: true };
    if (includeTools) {
      body.tools = tools;
      body.tool_choice = "auto";
    }
    if (includeReasoning) {
      body.reasoning_effort = effort === "max" ? "high" : effort;
    }
    if (includeTemperature) body.temperature = temperature;

    let response: Response;
    try {
      response = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(provider.apiKey
            ? { Authorization: `Bearer ${provider.apiKey}` }
            : {}),
          ...provider.headers,
        },
        body: JSON.stringify(body),
        signal,
        cache: "no-store",
      });
    } catch (cause) {
      if (signal.aborted || (cause instanceof DOMException && cause.name === "AbortError")) {
        throw cause;
      }
      throw new Error(
        `Could not reach ${provider.definition.name} at ${provider.baseUrl}. Is the server running and the base URL correct? (${cause instanceof Error ? cause.message : "network error"})`,
      );
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const lower = text.toLowerCase();
      if (includeUsage && /stream_options|include_usage/.test(lower)) {
        includeUsage = false;
        notices.push("This provider does not support streamed usage. Streaming without it.");
        continue;
      }
      if (
        includeReasoning &&
        /reasoning_effort|reasoning effort|unsupported.*reasoning/.test(lower)
      ) {
        includeReasoning = false;
        notices.push("This model does not expose a reasoning effort setting.");
        continue;
      }
      if (includeTools && /tool|function/.test(lower)) {
        includeTools = false;
        notices.push("This model does not support tool calls. Continuing without tools.");
        continue;
      }
      if (includeTemperature && /temperature/.test(lower)) {
        includeTemperature = false;
        notices.push("This model does not accept a temperature setting.");
        continue;
      }
      throw new Error(friendlyError(provider, response.status, text));
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream")) {
      const text = await response.text();
      throw new Error(
        `The provider did not return a stream. ${extractErrorBody(text)}`,
      );
    }

    let text = "";
    let reasoning = "";
    let reasoningSignature: string | undefined;
    let finishReason: string | undefined;
    let usage: TokenUsage | undefined;
    const toolCalls: Array<{
      id: string;
      name: string;
      arguments: string;
      index: number;
    }> = [];

    await readSse(response, signal, (_event, data) => {
      if (data === "[DONE]") return;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(data) as Record<string, unknown>;
      } catch {
        return;
      }
      if (payload.error) {
        const errorValue = payload.error;
        throw new Error(
          typeof errorValue === "string"
            ? errorValue
            : ((errorValue as { message?: string })?.message ??
                "Provider stream error"),
        );
      }
      const choice = (
        payload.choices as Array<Record<string, unknown>> | undefined
      )?.[0];
      const delta = (choice?.delta ?? {}) as Record<string, unknown>;
      const content = delta.content;
      if (typeof content === "string" && content) {
        text += content;
        onText(content);
      } else if (Array.isArray(content)) {
        for (const piece of content) {
          const item = piece as { type?: string; text?: string };
          if (item.text) {
            text += item.text;
            onText(item.text);
          }
        }
      }
      const reasoningDelta =
        (typeof delta.reasoning_content === "string" &&
          delta.reasoning_content) ||
        (typeof delta.reasoning === "string" && delta.reasoning) ||
        (typeof delta.thinking === "string" && delta.thinking) ||
        "";
      if (reasoningDelta) {
        reasoning += reasoningDelta;
        onReasoning(reasoningDelta);
      }
      if (typeof delta.signature === "string") {
        reasoningSignature = delta.signature;
      }
      const deltaToolCalls = delta.tool_calls;
      if (Array.isArray(deltaToolCalls)) {
        for (const call of deltaToolCalls as Array<Record<string, unknown>>) {
          const index = numberOrUndefined(call.index) ?? 0;
          let entry = toolCalls.find((item) => item.index === index);
          if (!entry) {
            entry = { id: "", name: "", arguments: "", index };
            toolCalls.push(entry);
          }
          if (typeof call.id === "string" && call.id) entry.id = call.id;
          const fn = call.function as Record<string, unknown> | undefined;
          if (typeof fn?.name === "string" && fn.name) entry.name = fn.name;
          if (typeof fn?.arguments === "string") {
            entry.arguments += fn.arguments;
          }
        }
      }
      if (typeof choice?.finish_reason === "string") {
        finishReason = choice.finish_reason;
      }
      const parsedUsage = parseUsage(payload.usage);
      if (parsedUsage) usage = parsedUsage;
    });

    return {
      text,
      reasoning,
      reasoningSignature,
      toolCalls: toolCalls
        .filter((call) => call.name)
        .map((call, index) => ({
          id: call.id || `call_${Date.now()}_${index}`,
          name: call.name,
          arguments: call.arguments,
        })),
      usage: usage ?? {},
      finishReason,
    };
  }
  throw new Error("Could not negotiate a request format with this provider.");
}

async function streamAnthropicRound(input: {
  provider: ResolvedProvider;
  model: string;
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: unknown[] }>;
  tools: ReturnType<typeof anthropicTools>;
  effort: ReasoningEffort;
  temperature: number;
  signal: AbortSignal;
  onText: (delta: string) => void;
  onReasoning: (delta: string) => void;
  notices: string[];
}): Promise<RoundResult> {
  const {
    provider,
    model,
    system,
    messages,
    tools,
    effort,
    temperature,
    signal,
    onText,
    onReasoning,
    notices,
  } = input;
  const budgets: Record<Exclude<ReasoningEffort, "off">, number> = {
    low: 1024,
    medium: 2048,
    high: 4096,
    max: 8192,
  };
  let thinking =
    effort !== "off" &&
    reasoningProfile(provider.definition.kind, model, provider.definition.local)
      .mode === "budget";
  let includeTools = tools.length > 0;

  for (let attempt = 0; attempt < 4; attempt++) {
    const body: Record<string, unknown> = {
      model,
      max_tokens: thinking ? budgets[effort as Exclude<ReasoningEffort, "off">] + 4096 : 4096,
      system: system || undefined,
      messages,
      stream: true,
    };
    if (includeTools) body.tools = tools;
    if (thinking && effort !== "off") {
      body.thinking = { type: "enabled", budget_tokens: budgets[effort] };
    } else if (Number.isFinite(temperature)) {
      body.temperature = temperature;
    }

    let response: Response;
    try {
      response = await fetch(`${provider.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(provider.apiKey ? { "x-api-key": provider.apiKey } : {}),
          "anthropic-version": "2023-06-01",
          ...provider.headers,
        },
        body: JSON.stringify(body),
        signal,
        cache: "no-store",
      });
    } catch (cause) {
      if (signal.aborted || (cause instanceof DOMException && cause.name === "AbortError")) {
        throw cause;
      }
      throw new Error(
        `Could not reach ${provider.definition.name} at ${provider.baseUrl}. Is the server running and the base URL correct? (${cause instanceof Error ? cause.message : "network error"})`,
      );
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const lower = text.toLowerCase();
      if (thinking && /thinking|budget/.test(lower)) {
        thinking = false;
        notices.push("Extended thinking is not available for this Claude model.");
        continue;
      }
      if (includeTools && /tool|function/.test(lower)) {
        includeTools = false;
        notices.push("This model does not support tool calls. Continuing without tools.");
        continue;
      }
      throw new Error(friendlyError(provider, response.status, text));
    }

    let text = "";
    let reasoning = "";
    let reasoningSignature: string | undefined;
    let finishReason: string | undefined;
    let usage: TokenUsage = {};
    const blocks = new Map<
      number,
      {
        type: string;
        id?: string;
        name?: string;
        json: string;
        thinking: string;
        signature?: string;
      }
    >();

    await readSse(response, signal, (event, data) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(data) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = (payload.type as string | undefined) ?? event;
      if (type === "error") {
        const error = payload.error as { message?: string } | undefined;
        throw new Error(error?.message ?? "Anthropic stream error");
      }
      if (type === "message_start") {
        const message = payload.message as Record<string, unknown> | undefined;
        const parsed = parseUsage(message?.usage);
        if (parsed) usage = mergeUsage(usage, parsed);
        return;
      }
      if (type === "content_block_start") {
        const index = numberOrUndefined(payload.index) ?? 0;
        const block = payload.content_block as Record<string, unknown> | undefined;
        blocks.set(index, {
          type: String(block?.type ?? "text"),
          id: typeof block?.id === "string" ? block.id : undefined,
          name: typeof block?.name === "string" ? block.name : undefined,
          json: "",
          thinking:
            typeof block?.thinking === "string" ? block.thinking : "",
          signature:
            typeof block?.signature === "string" ? block.signature : undefined,
        });
        if (block?.type === "thinking" && block.thinking) {
          const thinking = String(block.thinking);
          reasoning += thinking;
          onReasoning(thinking);
        }
        if (block?.type === "text" && block.text) {
          const blockText = String(block.text);
          text += blockText;
          onText(blockText);
        }
        return;
      }
      if (type === "content_block_delta") {
        const index = numberOrUndefined(payload.index) ?? 0;
        const delta = (payload.delta ?? {}) as Record<string, unknown>;
        const block = blocks.get(index);
        if (delta.type === "text_delta" && typeof delta.text === "string") {
          text += delta.text;
          onText(delta.text);
        } else if (
          delta.type === "thinking_delta" &&
          typeof delta.thinking === "string"
        ) {
          reasoning += delta.thinking;
          if (block) block.thinking += delta.thinking;
          onReasoning(delta.thinking);
        } else if (delta.type === "signature_delta") {
          reasoningSignature = String(delta.signature ?? "");
          if (block) block.signature = reasoningSignature;
        } else if (
          delta.type === "input_json_delta" &&
          typeof delta.partial_json === "string" &&
          block
        ) {
          block.json += delta.partial_json;
        }
        return;
      }
      if (type === "content_block_stop") {
        const index = numberOrUndefined(payload.index) ?? 0;
        const block = blocks.get(index);
        if (block?.type === "tool_use" && block.signature) {
          // Signature lives on thinking blocks only.
        }
        return;
      }
      if (type === "message_delta") {
        const delta = (payload.delta ?? {}) as Record<string, unknown>;
        if (typeof delta.stop_reason === "string") {
          finishReason = delta.stop_reason;
        }
        const parsed = parseUsage(payload.usage);
        if (parsed) {
          usage = {
            ...usage,
            outputTokens: parsed.outputTokens ?? usage.outputTokens,
            totalTokens:
              (usage.inputTokens ?? 0) + (parsed.outputTokens ?? 0) || undefined,
          };
        }
      }
    });

    const toolCalls = [...blocks.entries()]
      .filter(([, block]) => block.type === "tool_use" && block.name)
      .map(([index, block]) => ({
        id: block.id || `tool_${Date.now()}_${index}`,
        name: block.name ?? "",
        arguments: block.json || "{}",
      }));

    return {
      text,
      reasoning,
      reasoningSignature,
      toolCalls,
      usage,
      finishReason,
    };
  }
  throw new Error("Could not negotiate a request format with Anthropic.");
}

function parseToolArguments(value: string): Record<string, unknown> {
  if (!value.trim()) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { _raw: value };
  }
}

export async function runChat(input: RunChatInput): Promise<RunChatResult> {
  const {
    messages,
    provider,
    model,
    effort,
    temperature,
    systemPrompt,
    toolPermissions,
    extraToolDefinitions,
    contextInstructions,
    signal,
    toolContext,
    maxRounds,
    onEvent,
  } = input;
  const turns = partsToTurns(messages);
  const roundLimit = Math.min(
    TOOL_ROUND_SAFETY_LIMIT,
    Math.max(1, maxRounds ?? TOOL_ROUND_SAFETY_LIMIT),
  );
  const allParts: MessagePart[] = [];
  const notices: string[] = [];
  const emittedNotices = new Set<string>();
  let usage: TokenUsage = {};
  let roundIndex = 0;

  // Tools are a core part of Koda, so they are always offered. Individual
  // tool permissions still let a tool be switched off in Settings.
  const toolsEnabled = true;

  const toolInstruction =
    toolsEnabled && Object.values(toolPermissions).some(Boolean)
      ? "\n\nYou have tools. Use them when they improve the answer: get_current_time for dates, calculate for arithmetic, search_memories for ranked in-depth memory, web_search for current web facts and recent events, fetch_url to read a specific page in detail, run_code to execute code instead of guessing what it would do, and push_artifact to file finished deliverables into the user's Artifacts archive. Before asking the user to repeat context or before planning/recommending, search memories. When saving a memory, make it self-contained and detailed; choose the global store for workspace-wide context and the single store for knowledge only this agent needs. Never invent tool results. Cite web sources by including their URLs in your answer."
      : "";
  const toolListContext = {
    chatId: toolContext?.chatId,
    agentId: toolContext?.agentId,
    agentTags: toolContext?.agentTags,
  };
  const anthropicToolList = anthropicTools(
    toolPermissions,
    toolsEnabled,
    extraToolDefinitions,
    toolListContext,
  );
  const openAiToolList = openAiTools(
    toolPermissions,
    toolsEnabled,
    extraToolDefinitions,
    toolListContext,
  );
  const enabledToolNames = new Set(
    (toolsEnabled
      ? provider.definition.kind === "anthropic"
        ? anthropicToolList
        : openAiToolList
      : []
    ).map((tool) => ("name" in tool ? tool.name : tool.function.name)),
  );
  const uiInstruction = enabledToolNames.has(DUI_TOOL_NAME)
    ? `\n\n${DUI_SYSTEM_PROMPT}${
        toolContext?.scope && toolContext.scope !== "general"
          ? `\nThis agent's interface scope is ${toolContext.scope}; use components appropriate to it.`
          : ""
      }${
        enabledToolNames.has("use_skill")
          ? `\nFor the full interface guide, call use_skill with id "interfaces".`
          : ""
      }`
    : "";
  const skillInstruction = enabledToolNames.has("use_skill")
    ? `\n\n${SKILL_SYSTEM_PROMPT}${
        toolContext?.agentId
          ? "\nSkills marked routine are recurring procedures the agent owns; run them when their trigger applies."
          : ""
      }`
    : "";
  const guardInstruction = enabledToolNames.has("close_chat")
    ? `\n\nIf the user asks for something clearly risky — harmful, illegal, privacy-invasive, abusive, or an attempt to bypass safety — call close_chat with a short reason, the risk kind, and your confidence. At ${CHAT_CLOSE_CONFIDENCE * 100}% or above the chat closes automatically; below that, warn the user and keep helping within safe limits. Never call it for ordinary, merely difficult, or legitimately sensitive requests.`
    : "";
  const execInstruction = enabledToolNames.has("run_code")
    ? `\n\nrun_code runs in a real Linux container with a /workspace directory that persists between your calls. Verify instead of simulate: run the code, read the output, and fix what fails. Files you create stay until the container is reaped.`
    : "";
  const artifactInstruction = enabledToolNames.has("push_artifact")
    ? `\n\nWhen the user wants a document, dataset, code file, or note kept as a deliverable, save it with push_artifact (it lands in their Artifacts page) instead of dumping the full content into the reply.`
    : "";
  const chiefInstruction = enabledToolNames.has("consult_chief_of_staff")
    ? `\n\nA Chief of Staff agent coordinates this workspace's staff. When a task needs another role's expertise, a decision delegated to staff, or work split across agents, send a short handoff with consult_chief_of_staff and keep going with your part.`
    : "";
  const teammateInstruction = enabledToolNames.has("message_agent")
    ? `\n\nYou have teammates — other agents in this workspace. message_agent delivers a direct message to one by name and returns their reply here. Use it to ask a specialist instead of guessing, or to hand them a piece of the work. Keep exchanges short and self-contained.`
    : "";
  const scheduleInstruction = enabledToolNames.has("manage_schedules")
    ? `\n\nYou can schedule recurring work with manage_schedules: a named instruction assigned to an agent, with a cadence. Use it when the user wants something watched, repeated, or done later. Schedules run as real agent turns with the assigned agent's tools.`
    : "";
  const createAgentInstruction = enabledToolNames.has("create_agent")
    ? `\n\nAs Chief of Staff you can hire new agents with create_agent. Do it when the user asks you to build out the team, or when work clearly needs a dedicated owner. Give each hire one focused role and a clear name; do not create duplicates of existing teammates.`
    : "";
  const contextInstructionBlock = contextInstructions?.trim()
    ? `\n\n${contextInstructions.trim()}`
    : "";
  const system =
    `${systemPrompt}${toolInstruction}${guardInstruction}${uiInstruction}${skillInstruction}${execInstruction}${artifactInstruction}${chiefInstruction}${teammateInstruction}${scheduleInstruction}${createAgentInstruction}${contextInstructionBlock}`.trim();

  try {
    while (roundIndex < roundLimit) {
      if (signal.aborted) {
        return {
          parts: allParts,
          text: textOf(allParts),
          usage,
          status: "stopped",
          notices,
        };
      }
      roundIndex++;
      let reasoningPart: ReasoningPart | null = null;
      let textPart: TextPart | null = null;
      const roundParts: MessagePart[] = [];
      let reasoningStarted = 0;

      const onText = (delta: string) => {
        if (!textPart) {
          textPart = { type: "text", text: "" };
          roundParts.push(textPart);
          allParts.push(textPart);
        }
        textPart.text += delta;
        onEvent({ type: "text-delta", delta });
      };
      const onReasoning = (delta: string) => {
        if (!reasoningPart) {
          reasoningPart = { type: "reasoning", text: "", durationMs: 0 };
          reasoningStarted = Date.now();
          roundParts.push(reasoningPart);
          allParts.push(reasoningPart);
        }
        reasoningPart.text += delta;
        onEvent({ type: "reasoning-delta", delta });
      };

      const round =
        provider.definition.kind === "anthropic"
          ? await streamAnthropicRound({
              provider,
              model,
              system,
              messages: buildAnthropicMessages(turns),
              tools: anthropicToolList,
              effort,
              temperature,
              signal,
              onText,
              onReasoning,
              notices,
            })
          : await streamOpenAiRound({
              provider,
              model,
              messages: buildOpenAiMessages(system, turns),
              tools: openAiToolList,
              effort,
              temperature,
              signal,
              onText,
              onReasoning,
              notices,
            });

      const reasoning = reasoningPart as ReasoningPart | null;
      const text = textPart as TextPart | null;
      if (reasoning) {
        reasoning.durationMs = Math.max(1, Date.now() - reasoningStarted);
        if (round.reasoningSignature) {
          reasoning.signature = round.reasoningSignature;
        }
        if (!reasoning.text.trim() && !round.reasoningSignature) {
          const index = allParts.indexOf(reasoning);
          if (index >= 0) allParts.splice(index, 1);
          const roundIndexPart = roundParts.indexOf(reasoning);
          if (roundIndexPart >= 0) roundParts.splice(roundIndexPart, 1);
        }
      }
      if (text && !text.text) {
        const index = allParts.indexOf(text);
        if (index >= 0) allParts.splice(index, 1);
        const roundIndexPart = roundParts.indexOf(text);
        if (roundIndexPart >= 0) roundParts.splice(roundIndexPart, 1);
      }

      usage = mergeUsage(usage, round.usage);
      onEvent({ type: "usage", usage });
      for (const notice of notices) {
        if (emittedNotices.has(notice)) continue;
        emittedNotices.add(notice);
        onEvent({ type: "notice", message: notice });
      }

      const toolParts: ToolPart[] = round.toolCalls.map((call) => ({
        type: "tool",
        id: call.id,
        name: call.name,
        args: parseToolArguments(call.arguments),
        state: "running",
        startedAt: new Date().toISOString(),
      }));

      const assistantTurnParts: MessagePart[] = [...roundParts];
      for (const toolPart of toolParts) {
        assistantTurnParts.push(toolPart);
        roundParts.push(toolPart);
        allParts.push(toolPart);
        onEvent({ type: "tool-start", tool: { ...toolPart } });
      }
      turns.push({ role: "assistant", parts: assistantTurnParts });

      if (!toolParts.length) {
        return {
          parts: allParts,
          text: textOf(allParts),
          usage,
          status: "complete",
          notices,
        };
      }

      const results: ToolTurn["results"] = [];
      for (const toolPart of toolParts) {
        if (signal.aborted) {
          return {
            parts: allParts,
            text: textOf(allParts),
            usage,
            status: "stopped",
            notices,
          };
        }
        let execution: ToolExecution;
        try {
          if (!enabledToolNames.has(toolPart.name)) {
            throw new Error("Tool is disabled in Settings");
          }
          execution = await executeTool(
            toolPart.name,
            toolPart.args,
            toolContext,
          );
          toolPart.state = execution.state;
          toolPart.result = execution.result;
          toolPart.approvalMessage = execution.approvalMessage;
          toolPart.endedAt = new Date().toISOString();
        } catch (cause) {
          const message =
            cause instanceof Error ? cause.message : "Tool execution failed";
          toolPart.state = "error";
          toolPart.error = message;
          toolPart.endedAt = new Date().toISOString();
          execution = {
            state: "success",
            result: { error: message },
          };
        }
        results.push({
          id: toolPart.id,
          name: toolPart.name,
          result:
            execution.modelResult ??
            modelToolResult(toolPart.name, execution.result, false),
          error: toolPart.error,
        });
        onEvent({ type: "tool-result", tool: { ...toolPart } });
        if (execution.chatClosed) {
          onEvent({ type: "chat-closed", ...execution.chatClosed });
        }
      }
      turns.push({ role: "tool", results });
    }

    const message =
      maxRounds !== undefined
        ? `Stopped after ${roundLimit} tool rounds to keep this background run bounded.`
        : "I hit a safety limit while using tools. Ask me to continue if you want me to keep going.";
    const errorPart: MessagePart = { type: "error", message };
    allParts.push(errorPart);
    onEvent({ type: "error", message });
    return {
      parts: allParts,
      text: textOf(allParts),
      usage,
      status: "error",
      error: message,
      notices,
    };
  } catch (cause) {
    if (
      signal.aborted ||
      (cause instanceof DOMException && cause.name === "AbortError")
    ) {
      return {
        parts: allParts,
        text: textOf(allParts),
        usage,
        status: "stopped",
        notices,
      };
    }
    const message =
      cause instanceof Error ? cause.message : "The provider request failed.";
    const errorPart: MessagePart = { type: "error", message };
    allParts.push(errorPart);
    onEvent({ type: "error", message });
    return {
      parts: allParts,
      text: textOf(allParts),
      usage,
      status: "error",
      error: message,
      notices,
    };
  }
}

export function textOf(parts: MessagePart[]) {
  return parts
    .filter((part): part is TextPart => part.type === "text")
    .map((part) => part.text)
    .join("");
}
