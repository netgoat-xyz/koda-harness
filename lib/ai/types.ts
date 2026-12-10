/** Shared types for the agent chat layer. */

import type { MemoryKind, MemoryScope, MemorySearchResult } from "@/lib/memory-types";

export type ProviderKind = "openai" | "anthropic";

export type ReasoningEffort = "off" | "low" | "medium" | "high" | "max";

export type TokenUsage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  reasoningTokens?: number;
};

export type TextPart = {
  type: "text";
  text: string;
};

export type ReasoningPart = {
  type: "reasoning";
  text: string;
  /** Anthropic thinking signatures (needed to replay a turn). */
  signature?: string;
  durationMs?: number;
};

export type ToolState =
  | "running"
  | "success"
  | "error"
  | "pending-approval"
  | "approved"
  | "rejected";

export type ToolPart = {
  type: "tool";
  id: string;
  name: string;
  args: Record<string, unknown>;
  state: ToolState;
  result?: unknown;
  error?: string;
  startedAt?: string;
  endedAt?: string;
  /** Human-facing summary used by the approval card. */
  approvalMessage?: string;
};

export type ImagePart = {
  type: "image";
  src: string;
  alt?: string;
  caption?: string;
};

export type ErrorPart = {
  type: "error";
  message: string;
};

export type MessagePart =
  | TextPart
  | ReasoningPart
  | ToolPart
  | ImagePart
  | ErrorPart;

export type AttachmentKind = "image" | "audio" | "text";

export type Attachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  /** Data URL (images/audio) or the extracted text content (text files). */
  dataUrl?: string;
  text?: string;
  /** Description/transcription produced by the helper model, cached on the media. */
  describedText?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  parts?: MessagePart[];
  attachments?: Attachment[];
  providerId?: string;
  model?: string;
  usage?: TokenUsage;
  durationMs?: number;
  status?: "complete" | "streaming" | "stopped" | "error";
  error?: string;
};

export type ToolTask = {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "done";
};

export type ToolSource = {
  title: string;
  url: string;
  snippet?: string;
};

export type ToolTableResult = {
  kind: "table";
  title?: string;
  caption?: string;
  columns: string[];
  rows: string[][];
};

export type ToolTasksResult = {
  kind: "tasks";
  title?: string;
  tasks: ToolTask[];
};

export type ToolSourcesResult = {
  kind: "sources";
  sources: ToolSource[];
  content?: string;
  truncated?: boolean;
  links?: ToolSource[];
  engine?: string;
  fallbackReason?: string;
  note?: string;
};

export type ToolDiffResult = {
  kind: "diff";
  path: string;
  summary?: string;
  diff: string;
  approval?: ApprovalState;
};

export type ToolMemoriesResult = {
  kind: "memories";
  query?: string;
  memories: MemorySearchResult[];
  context?: string;
};

export type ToolMemorySavedResult = {
  kind: "memory-saved";
  id: string;
  title: string;
  summary: string;
  details: string;
  text: string;
  memoryKind: MemoryKind;
  scope?: MemoryScope;
  ownerName?: string;
  tags: string[];
  confidence: number;
  source?: string;
  date: string;
  createdAt: string;
};

export type ToolMemoryProposalResult = {
  kind: "memory-proposal";
  title: string;
  summary: string;
  details: string;
  text: string;
  memoryKind: MemoryKind;
  tags: string[];
  confidence: number;
  source?: string;
  approval?: ApprovalState;
};

export type ToolExecutionResult = {
  kind: "execution";
  language: string;
  code: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut?: boolean;
  durationMs: number;
  driver: "docker" | "local";
  image: string;
  /** Agent workstations persist; chat runtime containers are ephemeral. */
  persistent: boolean;
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
};

export type ToolArtifactSavedResult = {
  kind: "artifact-saved";
  id: string;
  title: string;
  artifactKind: string;
  groupId?: string;
  bytes?: number;
  fromContainer?: boolean;
};

export type ToolSwarmMemberResult = {
  kind: "swarm-member";
  name: string;
  role: string;
  contribution: string;
  status: "done" | "error";
  error?: string;
};

export type ToolChiefResult = {
  kind: "chief-message";
  chiefName: string;
  topic: string;
  delivered: boolean;
};

export type ToolAgentMessageResult = {
  kind: "agent-message";
  /** Recipient display name. */
  to: string;
  topic?: string;
  /** Present when the teammate answered inline. */
  reply?: string;
  delivered: boolean;
  /** Set when delivery worked but the reply failed. */
  replyError?: string;
};

export type ApprovalState = {
  status: "pending" | "approved" | "rejected";
  decidedAt?: string;
};

export type ChatRisk =
  | "harmful"
  | "illegal"
  | "privacy"
  | "security"
  | "abuse"
  | "self-harm"
  | "other";

export type ToolChatClosedResult = {
  kind: "chat-closed";
  /** True only when the confidence gate was met and the chat is locked. */
  closed: boolean;
  reason: string;
  confidence: number;
  threshold: number;
  risk?: ChatRisk;
};

export type ToolResult =
  | ToolTableResult
  | ToolTasksResult
  | ToolSourcesResult
  | ToolDiffResult
  | ToolMemoriesResult
  | ToolMemorySavedResult
  | ToolMemoryProposalResult
  | ToolChatClosedResult
  | ToolExecutionResult
  | ToolArtifactSavedResult
  | ToolSwarmMemberResult
  | ToolChiefResult
  | ToolAgentMessageResult
  | Record<string, unknown>;

export type ChatStreamEvent =
  | {
      type: "start";
      messageId: string;
      providerId: string;
      model: string;
    }
  | { type: "reasoning-delta"; delta: string }
  | { type: "text-delta"; delta: string }
  | { type: "tool-start"; tool: ToolPart }
  | { type: "tool-result"; tool: ToolPart }
  | { type: "notice"; message: string }
  | {
      type: "chat-closed";
      closed: boolean;
      reason: string;
      confidence: number;
      threshold: number;
      risk?: ChatRisk;
    }
  | { type: "usage"; usage: TokenUsage }
  | { type: "done"; message: ChatMessage }
  | { type: "error"; message: string; messageId?: string };

export type ProviderDefinition = {
  id: string;
  name: string;
  kind: ProviderKind;
  description: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  local: boolean;
  keyless: boolean;
  envKeys: string[];
  docsUrl?: string;
  custom?: boolean;
};

export type ProviderSettings = {
  enabled?: boolean;
  apiKey?: string;
  baseUrl?: string;
  defaultModel?: string;
  models?: string[];
  headers?: Record<string, string>;
};

export type ProviderCustomDefinition = {
  id: string;
  name: string;
  kind: ProviderKind;
  description?: string;
  baseUrl: string;
  models: string[];
  defaultModel?: string;
  headers?: Record<string, string>;
};

export type WebSearchProvider = "auto" | "exa" | "duckduckgo";

export type WebSearchSettings = {
  /** Auto uses Exa when EXA_API_KEY is set, otherwise DuckDuckGo. */
  provider: WebSearchProvider;
};

export type RuntimeSettings = {
  /** IANA timezone, e.g. Europe/Berlin. Empty means "not provided". */
  timezone: string;
  /** BCP 47 locale, e.g. en-US. Empty falls back to request hints. */
  locale: string;
  /** Free-form location. Empty means "not provided". */
  location: string;
};

/** A provider/model pair used for work outside the main chat model. */
export type AuxiliaryModelRef = {
  providerId: string;
  model: string;
};

export type AppSettings = {
  defaultProviderId?: string;
  defaultModel?: string;
  defaultEffort: ReasoningEffort;
  toolsEnabled: boolean;
  toolPermissions: Record<string, boolean>;
  webSearch: WebSearchSettings;
  runtime: RuntimeSettings;
  /** Friendly labels for long provider model ids, keyed by id. */
  modelNames: Record<string, string>;
  /** Per-model context window size overrides, in tokens. */
  contextLimits: Record<string, number>;
  /** Machine/built-in skill ids the user has turned off. */
  disabledSkills: string[];
  systemPrompt: string;
  temperature: number;
  /** Used to embed memories for semantic search. Empty disables it. */
  embeddingModel: AuxiliaryModelRef;
  /** Describes images and transcribes audio the chat model cannot read. */
  describeModel: AuxiliaryModelRef;
};

export type ProviderView = ProviderDefinition & {
  enabled: boolean;
  configured: boolean;
  hasApiKey: boolean;
  keyHint?: string;
  keySource: "settings" | "environment" | "none" | "not-needed";
  models: string[];
  defaultModel: string;
  available?: boolean;
  custom: boolean;
  settings: {
    baseUrl: string;
    apiKeySet: boolean;
    headers?: Record<string, string>;
    models: string[];
    defaultModel: string;
    enabled: boolean;
  };
};
