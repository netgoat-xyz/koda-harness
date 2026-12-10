import { ObjectId } from "mongodb";
import type {
  Agent,
  AgentProfile,
  AppNotification,
  Artifact,
  ArtifactGroup,
  Attachment,
  ChannelMessage,
  ChannelRecord,
  ChannelSummary,
  ChatRecord,
  ChatRisk,
  ChatSummary,
  McpServer,
  MessagePart,
  NotificationTone,
  ReasoningEffort,
  TokenUsage,
  Workflow,
  WorkflowCadence,
} from "@/lib/types";
import type { Memory, MemoryKind } from "@/lib/memory-types";
import { deriveMemoryTitle, isMemoryKind } from "@/lib/memory-normalize";

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: Date;
  parts?: MessagePart[];
  attachments?: Attachment[];
  providerId?: string;
  model?: string;
  usage?: TokenUsage;
  durationMs?: number;
  status?: "complete" | "streaming" | "stopped" | "error";
  error?: string;
};

export type WorkspaceDoc = {
  _id: ObjectId;
  name: string;
  slug: string;
  image?: string;
  createdAt: Date;
};

export type ProjectDoc = {
  _id: ObjectId;
  name: string;
  workspace: string;
  /** Manual ordering set from the projects page. */
  order?: number;
  createdAt: Date;
};

export type ChatDoc = {
  _id: ObjectId;
  slug: string;
  title: string;
  /** Who owns the title: derived, model-generated, or set by the user. */
  titleSource?: "auto" | "ai" | "manual";
  emoji?: string;
  workspace?: string;
  projectId?: ObjectId;
  messages?: StoredMessage[];
  /** Minimal skill packs active in this chat (Office / Frontend / General). */
  skillPacks?: string[];
  /** Set when the chat is locked; a closed chat rejects new messages. */
  closedAt?: Date;
  closedReason?: string;
  closedConfidence?: number;
  closedRisk?: ChatRisk;
  closedBy?: "ai" | "user";
  /** Continuity summary of compacted older turns. */
  contextSummary?: string;
  compactedAt?: Date;
  compactedCount?: number;
  createdAt: Date;
  updatedAt: Date;
};

export type MemoryDoc = {
  _id: ObjectId;
  text: string;
  /** Optional vector from the configured embedding model, for semantic search. */
  embedding?: number[];
  title?: string;
  summary?: string;
  details?: string;
  kind?: MemoryKind;
  /** "global" is workspace-wide; "single" belongs to one agent. */
  scope?: "global" | "single";
  /** Agent id for single memories. */
  ownerId?: string;
  tags?: string[];
  confidence?: number;
  source?: string;
  pinned?: boolean;
  useCount?: number;
  lastUsedAt?: Date;
  /** Last time an agent refreshed or re-confirmed the memory. */
  lastConfirmedAt?: Date;
  date: string;
  createdAt: Date;
  updatedAt?: Date;
};

export type NotificationDoc = {
  _id: ObjectId;
  title: string;
  body: string;
  time: string;
  tone: NotificationTone;
  read: boolean;
  createdAt: Date;
};

export type AgentDoc = {
  _id: ObjectId;
  role: string;
  name: string;
  message: string;
  unread: boolean;
  featured: boolean;
  color: string;
  shape: string;
  seed: string;
  order: number;
  /** Manual folder grouping in the agents sidebar. */
  folderId?: ObjectId;
  dateLabel?: string;
  messages?: StoredMessage[];
  providerId?: string;
  model?: string;
  systemPrompt?: string;
  temperature?: number;
  toolsEnabled?: boolean;
  effort?: ReasoningEffort;
  /** Role tags. "chief-of-staff" marks the agent other agents report to. */
  tags?: string[];
  /** The agent's personal Docker workstation. */
  container?: {
    enabled: boolean;
    image: string;
  };
  /** Global app skills the user attached to this agent. */
  skillIds?: string[];
  /** Background memory consolidation (dreaming). */
  dreaming?: boolean;
  dreamSchedule?: "daily" | "weekly" | "manual";
  /** Self-optimized instructions written by the agent during dreaming. */
  learnedInstructions?: string;
  lastDreamAt?: Date;
  lastDreamSummary?: string;
  dreamCount?: number;
  /** Short-lived lock so overlapping dream runs cannot double-write. */
  dreamingStartedAt?: Date;
  /** Automatic chat refresh of global + single memories. */
  lastMemoryRefreshAt?: Date;
  memoryRefreshAttemptAt?: Date;
  memoryRefreshStartedAt?: Date;
  memoryRefreshCount?: number;
  lastMemoryRefreshSummary?: string;
  memoryRefreshLastError?: string;
  /** Autonomous lifetime mode. */
  lifetime?: {
    enabled: boolean;
    intervalMinutes: number;
    brief: string;
  };
  /** Short-lived lock so overlapping lifetime check-ins cannot double-run. */
  lifetimeStartedAt?: Date;
  lifetimeNextAt?: Date;
  lifetimeLastAt?: Date;
  lifetimeRuns?: number;
  lifetimeFailures?: number;
  lifetimeLastSummary?: string;
  lifetimeActivity?: Array<{
    at: Date;
    status: "idle" | "acted" | "error";
    summary: string;
  }>;
  /** Continuity summary of compacted older turns. */
  contextSummary?: string;
  compactedAt?: Date;
  compactedCount?: number;
  createdAt: Date;
  updatedAt: Date;
};

export function agentRecord(doc: AgentDoc): Agent {
  return {
    id: doc._id.toString(),
    role: doc.role,
    name: doc.name,
    message: doc.message,
    unread: doc.unread,
    featured: doc.featured,
    color: doc.color,
    shape: doc.shape,
    seed: doc.seed,
    order: doc.order,
    folderId: doc.folderId?.toString(),
    dateLabel: doc.dateLabel,
    messages: (doc.messages ?? []).map((message) => ({
      ...message,
      createdAt: message.createdAt.toISOString(),
    })),
    updatedAt: doc.updatedAt.toISOString(),
    providerId: doc.providerId,
    model: doc.model,
    systemPrompt: doc.systemPrompt,
    temperature: doc.temperature,
    toolsEnabled: doc.toolsEnabled,
    effort: doc.effort,
    dreaming: Boolean(doc.dreaming),
    dreamSchedule: doc.dreamSchedule ?? "daily",
    learnedInstructions: doc.learnedInstructions ?? "",
    ...(doc.lastDreamAt ? { lastDreamAt: doc.lastDreamAt.toISOString() } : {}),
    lastDreamSummary: doc.lastDreamSummary ?? "",
    dreamCount: doc.dreamCount ?? 0,
    ...(doc.lastMemoryRefreshAt
      ? { lastMemoryRefreshAt: doc.lastMemoryRefreshAt.toISOString() }
      : {}),
    memoryRefreshCount: doc.memoryRefreshCount ?? 0,
    lastMemoryRefreshSummary: doc.lastMemoryRefreshSummary ?? "",
    ...(doc.memoryRefreshLastError
      ? { memoryRefreshLastError: doc.memoryRefreshLastError }
      : {}),
    tags: doc.tags ?? [],
    ...(doc.container ? { container: doc.container } : {}),
    skillIds: doc.skillIds ?? [],
    lifetime: {
      enabled: Boolean(doc.lifetime?.enabled),
      intervalMinutes: doc.lifetime?.intervalMinutes ?? 60,
      brief: doc.lifetime?.brief ?? "",
    },
    ...(doc.lifetimeNextAt
      ? { lifetimeNextAt: doc.lifetimeNextAt.toISOString() }
      : {}),
    ...(doc.lifetimeLastAt
      ? { lifetimeLastAt: doc.lifetimeLastAt.toISOString() }
      : {}),
    lifetimeRuns: doc.lifetimeRuns ?? 0,
    lifetimeFailures: doc.lifetimeFailures ?? 0,
    lifetimeLastSummary: doc.lifetimeLastSummary ?? "",
    lifetimeActivity: (doc.lifetimeActivity ?? []).map((entry) => ({
      at: entry.at.toISOString(),
      status: entry.status,
      summary: entry.summary,
    })),
  };
}

/* --------------------------------- folders -------------------------------- */

export type AgentFolderDoc = {
  _id: ObjectId;
  name: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};

/** The small identity payload channels and pickers use. */
export function agentProfile(doc: AgentDoc): AgentProfile {
  return {
    id: doc._id.toString(),
    name: doc.name,
    role: doc.role,
    color: doc.color,
    shape: doc.shape,
    seed: doc.seed,
    ...(doc.tags?.length ? { tags: doc.tags } : {}),
  };
}

/* -------------------------------- channels -------------------------------- */

export type ChannelMessageDoc = StoredMessage & {
  /** Which agent spoke. Absent on user turns. */
  agentId?: string;
  agentName?: string;
};

export type ChannelDoc = {
  _id: ObjectId;
  name: string;
  emoji: string;
  /** Agent ids stay strings so they match the API and memory records. */
  agentIds: string[];
  messages?: ChannelMessageDoc[];
  preview?: string;
  createdAt: Date;
  updatedAt: Date;
};

export function channelMessageRecord(
  message: ChannelMessageDoc,
): ChannelMessage {
  return {
    ...message,
    createdAt: message.createdAt.toISOString(),
  };
}

export function channelSummaryRecord(
  doc: ChannelDoc,
  participants: AgentProfile[],
): ChannelSummary {
  const messages = doc.messages ?? [];
  const last = [...messages]
    .reverse()
    .find((message) => (message.text ?? "").trim().length > 0);
  return {
    id: doc._id.toString(),
    name: doc.name,
    emoji: doc.emoji,
    agentIds: doc.agentIds,
    participants,
    preview: (doc.preview ?? last?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
    messageCount: messages.length,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function channelRecord(
  doc: ChannelDoc,
  participants: AgentProfile[],
): ChannelRecord {
  return {
    ...channelSummaryRecord(doc, participants),
    messages: (doc.messages ?? []).map(channelMessageRecord),
    createdAt: doc.createdAt.toISOString(),
  };
}

/* -------------------------------- workflows ------------------------------- */

export type WorkflowDoc = {
  _id: ObjectId;
  name: string;
  instructions: string;
  agentId: ObjectId;
  agentName: string;
  cadence: WorkflowCadence;
  everyMinutes?: number;
  nextRunAt: Date;
  enabled: boolean;
  createdBy: "user" | "agent";
  createdByAgentId?: ObjectId;
  lastRunAt?: Date;
  lastStatus?: "success" | "error" | "running";
  lastSummary?: string;
  lastError?: string;
  runCount?: number;
  failures?: number;
  history?: Array<{
    at: Date;
    status: "success" | "error";
    summary: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
};

export function workflowRecord(doc: WorkflowDoc): Workflow {
  return {
    id: doc._id.toString(),
    name: doc.name,
    instructions: doc.instructions,
    agentId: doc.agentId.toString(),
    agentName: doc.agentName,
    cadence: doc.cadence,
    ...(doc.everyMinutes ? { everyMinutes: doc.everyMinutes } : {}),
    nextRunAt: doc.nextRunAt.toISOString(),
    enabled: doc.enabled,
    createdBy: doc.createdBy,
    ...(doc.lastRunAt ? { lastRunAt: doc.lastRunAt.toISOString() } : {}),
    ...(doc.lastStatus ? { lastStatus: doc.lastStatus } : {}),
    lastSummary: doc.lastSummary ?? "",
    ...(doc.lastError ? { lastError: doc.lastError } : {}),
    runCount: doc.runCount ?? 0,
    failures: doc.failures ?? 0,
    history: (doc.history ?? []).slice(-8).map((entry) => ({
      at: entry.at.toISOString(),
      status: entry.status,
      summary: entry.summary,
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export type ArtifactDoc = {
  _id: ObjectId;
  title: string;
  kind: string;
  workspace: string;
  groupId?: ObjectId;
  starred?: boolean;
  status?: "ready" | "generating";
  description?: string;
  language?: string;
  /** Text content, capped so a single Mongo document stays small. */
  content?: string;
  /** Small binary payload kept inline as base64. */
  file?: { name: string; mime: string; size: number; data: string };
  source?: { type: "user" | "chat" | "agent"; id?: string; name?: string };
  model?: string;
  order?: number;
  createdAt: Date;
  updatedAt: Date;
};

export type ArtifactGroupDoc = {
  _id: ObjectId;
  name: string;
  workspace: string;
  order?: number;
  createdAt: Date;
};

export type McpServerDoc = {
  _id: ObjectId;
  id: string;
  name: string;
  category?: string;
  icon?: string;
  transport: "stdio" | "http";
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  lastStatus?: "connected" | "error" | "never";
  lastError?: string;
  toolCount?: number;
  lastConnectedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

export function agentReply(role: string, name: string) {
  const r = role.toLowerCase();
  if (r.includes("research")) {
    return "I’ll start with the sources, check what is current, and bring back a short brief with the open questions.";
  }
  if (r.includes("frontend") || r.includes("engineer")) {
    return "I’ll take the first pass on the implementation and keep the diff small. Send me the screen or the bug and I’ll start there.";
  }
  if (r.includes("documentation") || r.includes("writer")) {
    return "I’ll turn the decisions into a page someone can follow, with the examples and edges called out.";
  }
  if (r.includes("quality") || r.includes("review") || r.includes("security")) {
    return "I’ll read the change for risky edges first, then the details. I’ll flag anything that needs a second look.";
  }
  if (r.includes("devops") || r.includes("sre")) {
    return "I’ll check the path to production and make the next deploy boring. Point me at the environment or the failure.";
  }
  if (r.includes("community") || r.includes("support")) {
    return "I’ll look after the people side: the question, the context and the follow-up. What should I pick up first?";
  }
  if (r.includes("strateg")) {
    return "I’ll frame the problem, name the tradeoffs and give you a plan you can actually sequence.";
  }
  return `I’m on it. As ${name}, your ${role.toLowerCase()}, I’ll take the first pass and come back with the next step.`;
}

export function asObjectId(value: string) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export function makeSlug(seed = crypto.randomUUID(), now = Date.now()) {
  return Buffer.from(`${seed}:${now}`).toString("base64url");
}

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function chatSummary(doc: ChatDoc): ChatSummary {
  return {
    id: doc._id.toString(),
    slug: doc.slug,
    title: doc.title,
    emoji: doc.emoji ?? "📄",
    ...(doc.projectId ? { projectId: doc.projectId.toString() } : {}),
    closed: Boolean(doc.closedAt),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function chatRecord(doc: ChatDoc): ChatRecord {
  return {
    ...chatSummary(doc),
    createdAt: doc.createdAt.toISOString(),
    ...(doc.skillPacks?.length ? { skillPacks: doc.skillPacks } : {}),
    ...(doc.closedAt ? { closedAt: doc.closedAt.toISOString() } : {}),
    ...(doc.closedReason ? { closedReason: doc.closedReason } : {}),
    ...(typeof doc.closedConfidence === "number"
      ? { closedConfidence: doc.closedConfidence }
      : {}),
    ...(doc.closedRisk ? { closedRisk: doc.closedRisk } : {}),
    ...(doc.closedBy ? { closedBy: doc.closedBy } : {}),
    messages: (doc.messages ?? []).map((message) => ({
      ...message,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

export function artifactRecord(doc: ArtifactDoc): Artifact {
  return {
    id: doc._id.toString(),
    title: doc.title,
    kind: (doc.kind ?? "file") as Artifact["kind"],
    workspace: doc.workspace,
    ...(doc.groupId ? { groupId: doc.groupId.toString() } : {}),
    starred: doc.starred === true,
    status: doc.status === "generating" ? "generating" : "ready",
    ...(doc.description ? { description: doc.description } : {}),
    ...(doc.language ? { language: doc.language } : {}),
    ...(doc.content || doc.file
      ? { bytes: doc.file?.size ?? Buffer.byteLength(doc.content ?? "", "utf8") }
      : {}),
    ...(doc.source ? { source: doc.source } : {}),
    ...(doc.model ? { model: doc.model } : {}),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function artifactGroupRecord(doc: ArtifactGroupDoc): ArtifactGroup {
  return {
    id: doc._id.toString(),
    name: doc.name,
    workspace: doc.workspace,
    order: doc.order ?? 0,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function mcpServerRecord(doc: McpServerDoc): McpServer {
  return {
    id: doc.id,
    name: doc.name,
    ...(doc.category ? { category: doc.category } : {}),
    ...(doc.icon ? { icon: doc.icon } : {}),
    transport: doc.transport,
    ...(doc.command ? { command: doc.command } : {}),
    ...(doc.args?.length ? { args: doc.args } : {}),
    ...(doc.env ? { env: doc.env } : {}),
    ...(doc.url ? { url: doc.url } : {}),
    ...(doc.headers ? { headers: doc.headers } : {}),
    enabled: doc.enabled !== false,
    ...(doc.lastStatus ? { lastStatus: doc.lastStatus } : {}),
    ...(doc.lastError ? { lastError: doc.lastError } : {}),
    ...(typeof doc.toolCount === "number" ? { toolCount: doc.toolCount } : {}),
    ...(doc.lastConnectedAt
      ? { lastConnectedAt: doc.lastConnectedAt.toISOString() }
      : {}),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function memoryRecord(doc: MemoryDoc): Memory {
  const text = doc.text ?? "";
  const summary = doc.summary || doc.title || text;
  const details = doc.details || "";
  return {
    id: doc._id.toString(),
    title: doc.title || deriveMemoryTitle(summary),
    summary,
    details,
    text,
    kind: isMemoryKind(doc.kind) ? doc.kind : "fact",
    scope: doc.scope === "single" ? "single" : "global",
    ...(doc.scope === "single" && doc.ownerId
      ? { ownerId: doc.ownerId }
      : {}),
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    confidence:
      typeof doc.confidence === "number" ? doc.confidence : 1,
    ...(doc.source ? { source: doc.source } : {}),
    date: doc.date,
    createdAt: doc.createdAt.toISOString(),
    ...(doc.updatedAt ? { updatedAt: doc.updatedAt.toISOString() } : {}),
    ...(doc.lastConfirmedAt
      ? { lastConfirmedAt: doc.lastConfirmedAt.toISOString() }
      : {}),
    pinned: doc.pinned === true,
    useCount: typeof doc.useCount === "number" ? doc.useCount : 0,
    ...(doc.lastUsedAt ? { lastUsedAt: doc.lastUsedAt.toISOString() } : {}),
  };
}

export function notificationRecord(doc: NotificationDoc): AppNotification & {
  id: string;
} {
  return {
    id: doc._id.toString(),
    title: doc.title,
    body: doc.body,
    time: doc.time,
    tone: doc.tone,
    read: doc.read,
  };
}

export function toTitle(text: string) {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= 48) return clean || "New Chat";
  return `${clean.slice(0, 47)}…`;
}

export function assistantReply(text: string) {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  if (/\b(memory|memories|remember)\b/.test(lower)) {
    return "Noted. I’ll keep that in mind for this workspace. You can review or edit saved memories from the Memories page.";
  }
  if (/\b(artifact|artifacts)\b/.test(lower)) {
    return "I can keep that with your artifacts. Open the Artifacts page to review the workspace files and notes.";
  }
  if (/\b(help|how|what)\b/.test(lower)) {
    return "Here’s what I can do: keep this conversation in your workspace, save memories, and send you inbox updates.";
  }
  if (/\b(hello|hi|hey)\b/.test(lower)) {
    return "Hi! This chat is saved to your workspace, so it will still be here when you come back.";
  }
  return "Saved to your workspace. What would you like to work on next?";
}
