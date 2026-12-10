import type {
  ChatMessage,
  ChatRisk,
  ReasoningEffort,
} from "@/lib/ai/types";

export type {
  Attachment,
  ChatMessage,
  ChatRisk,
  ChatStreamEvent,
  MessagePart,
  ProviderKind,
  ProviderView,
  ReasoningEffort,
  ReasoningPart,
  TokenUsage,
  ToolPart,
  ToolResult,
  ToolSource,
  ToolTask,
} from "@/lib/ai/types";

export type NotificationTone = "info" | "success" | "warning";

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  tone: NotificationTone;
};

export type ChatSummary = {
  id: string;
  slug: string;
  title: string;
  emoji: string;
  projectId?: string;
  /** True when the chat is locked and will not accept new messages. */
  closed: boolean;
  updatedAt: string;
};

export type ChatRecord = ChatSummary & {
  messages: ChatMessage[];
  createdAt: string;
  closedAt?: string;
  closedReason?: string;
  closedConfidence?: number;
  closedRisk?: ChatRisk;
  closedBy?: "ai" | "user";
  /** Minimal skill packs active in this chat (Office / Frontend / General). */
  skillPacks?: string[];
};


export type Workspace = {
  id: string;
  name: string;
  slug: string;
  image?: string;
};

export type Project = {
  id: string;
  name: string;
  workspace: string;
};

/** A Docker workstation an agent keeps as its own machine. */
export type AgentContainerConfig = {
  enabled: boolean;
  image: string;
};

/** Live state of one container, reported by the workstation API. */
export type ContainerStatus = {
  key: string;
  driver: "docker" | "local" | "unavailable";
  image: string;
  persistent: boolean;
  running: boolean;
  lastUsedAt?: string;
  /** Milliseconds of idle time before the reaper removes the container. */
  idleTtlMs: number;
  expiresAt?: string;
  error?: string;
};

export type AgentMessage = ChatMessage;

/** Recurring scheduled work assigned to one agent. */
export type WorkflowCadence = "once" | "hourly" | "daily" | "weekly" | "custom";

export type WorkflowRun = {
  at: string;
  status: "success" | "error";
  summary: string;
};

export type Workflow = {
  id: string;
  name: string;
  instructions: string;
  agentId: string;
  agentName: string;
  cadence: WorkflowCadence;
  /** Interval for cadence "custom", in minutes (15–10080). */
  everyMinutes?: number;
  nextRunAt: string;
  enabled: boolean;
  createdBy: "user" | "agent";
  lastRunAt?: string;
  lastStatus?: "success" | "error" | "running";
  lastSummary: string;
  lastError?: string;
  runCount: number;
  failures: number;
  history: WorkflowRun[];
  createdAt: string;
  updatedAt: string;
};

/**
 * A lifetime agent keeps its own shift: it wakes on an interval, reviews the
 * workspace, and decides whether there is useful work to do.
 */
export type AgentLifetime = {
  enabled: boolean;
  /** Minutes between self-directed check-ins (15–1440). */
  intervalMinutes: number;
  /** What the agent should watch for and own while on shift. */
  brief: string;
};

export type LifetimeActivity = {
  at: string;
  status: "idle" | "acted" | "error";
  summary: string;
};

export type Agent = {
  id: string;
  role: string;
  name: string;
  message: string;
  unread: boolean;
  featured: boolean;
  color: string;
  shape: string;
  seed: string;
  order: number;
  dateLabel?: string;
  messages: AgentMessage[];
  updatedAt: string;
  providerId?: string;
  model?: string;
  systemPrompt?: string;
  temperature?: number;
  toolsEnabled?: boolean;
  effort?: ReasoningEffort;
  dreaming: boolean;
  dreamSchedule: "daily" | "weekly" | "manual";
  learnedInstructions: string;
  lastDreamAt?: string;
  lastDreamSummary: string;
  dreamCount: number;
  /** Last automatic memory refresh from chat history. */
  lastMemoryRefreshAt?: string;
  memoryRefreshCount: number;
  lastMemoryRefreshSummary: string;
  memoryRefreshLastError?: string;
  /** Role tags. "chief-of-staff" marks the agent other agents report to. */
  tags?: string[];
  /** Manual folder grouping in the agents sidebar. */
  folderId?: string;
  /** The agent's personal Docker workstation. */
  container?: AgentContainerConfig;
  /** Global app skills the user attached to this agent. */
  skillIds?: string[];
  /** Autonomous lifetime mode: self-prompted check-ins on an interval. */
  lifetime: AgentLifetime;
  lifetimeNextAt?: string;
  lifetimeLastAt?: string;
  lifetimeRuns: number;
  lifetimeFailures: number;
  lifetimeLastSummary: string;
  lifetimeActivity: LifetimeActivity[];
};

export const CHIEF_OF_STAFF_TAG = "chief-of-staff";

/** The identity fields every avatar / speaker label needs. */
export type AgentProfile = Pick<
  Agent,
  "id" | "name" | "role" | "color" | "shape" | "seed"
> & {
  tags?: string[];
};

/** A user-created folder in the agents sidebar. */
export type AgentFolder = {
  id: string;
  name: string;
  order: number;
  agentCount: number;
};

/** One message in a multi-agent channel. */
export type ChannelMessage = ChatMessage & {
  /** Present on assistant turns: which agent spoke. */
  agentId?: string;
  agentName?: string;
};

export type ChannelSummary = {
  id: string;
  name: string;
  emoji: string;
  agentIds: string[];
  participants: AgentProfile[];
  preview: string;
  messageCount: number;
  updatedAt: string;
};

export type ChannelRecord = ChannelSummary & {
  messages: ChannelMessage[];
  createdAt: string;
};

/** Streamed channel reply events, tagged by speaker. */
export type ChannelStreamEvent =
  | {
      type: "agent-start";
      agentId: string;
      messageId: string;
      agent: AgentProfile;
    }
  | {
      type: "agent-event";
      agentId: string;
      event: import("@/lib/ai/types").ChatStreamEvent;
    }
  | {
      type: "done";
      agentId: string;
      message: ChannelMessage;
    }
  | { type: "error"; agentId?: string; message: string }
  | { type: "channel-done" };

export function isChiefOfStaff(agent: Pick<Agent, "tags">) {
  return Boolean(agent.tags?.includes(CHIEF_OF_STAFF_TAG));
}

export type ArtifactKind =
  | "doc"
  | "slides"
  | "design"
  | "code"
  | "sheet"
  | "file";

export const ARTIFACT_KINDS: ArtifactKind[] = [
  "doc",
  "slides",
  "design",
  "code",
  "sheet",
  "file",
];

export type ArtifactSource = {
  type: "user" | "chat" | "agent";
  id?: string;
  name?: string;
};

export type Artifact = {
  id: string;
  title: string;
  kind: ArtifactKind;
  groupId?: string;
  workspace: string;
  starred: boolean;
  status: "ready" | "generating";
  description?: string;
  language?: string;
  /** Byte size of content or the attached file. */
  bytes?: number;
  source?: ArtifactSource;
  model?: string;
  createdAt: string;
  updatedAt: string;
};

export type ArtifactGroup = {
  id: string;
  name: string;
  workspace: string;
  order: number;
  createdAt: string;
};

export type McpTransport = "stdio" | "http";

export type McpServer = {
  id: string;
  name: string;
  /** Marketplace category, e.g. "Engineering" or "Productivity". */
  category?: string;
  /** Brand icon slug used by the marketplace and the server list. */
  icon?: string;
  transport: McpTransport;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  /** Set by the last connect attempt. */
  lastStatus?: "connected" | "error" | "never";
  lastError?: string;
  toolCount?: number;
  lastConnectedAt?: string;
  createdAt: string;
  updatedAt: string;
};

/** One MCP tool as the model sees it. */
export type McpToolView = {
  /** Qualified name, e.g. mcp_github_create_issue. */
  name: string;
  serverId: string;
  serverName: string;
  title: string;
  description: string;
};
