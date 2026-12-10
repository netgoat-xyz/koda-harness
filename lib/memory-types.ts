export const MEMORY_KINDS = [
  "fact",
  "preference",
  "decision",
  "project",
  "person",
  "procedure",
  "insight",
] as const;

export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  fact: "Fact",
  preference: "Preference",
  decision: "Decision",
  project: "Project",
  person: "Person",
  procedure: "Procedure",
  insight: "Insight",
};

/**
 * Two stores:
 * - global: shared by the whole workspace (every chat and every agent).
 * - single: owned by one agent; only that agent can recall or refine it.
 */
export const MEMORY_SCOPES = ["global", "single"] as const;

export type MemoryScope = (typeof MEMORY_SCOPES)[number];

export const MEMORY_SCOPE_LABEL: Record<MemoryScope, string> = {
  global: "Global",
  single: "Single",
};

export const MEMORY_SCOPE_DESCRIPTION: Record<MemoryScope, string> = {
  global: "Shared with every chat and agent.",
  single: "Private to one agent.",
};

export type Memory = {
  id: string;
  title: string;
  summary: string;
  details: string;
  /** Backwards-compatible full text. */
  text: string;
  kind: MemoryKind;
  scope: MemoryScope;
  /** Owning agent for a single memory. */
  ownerId?: string;
  /** Resolved agent name for display. */
  ownerName?: string;
  tags: string[];
  confidence: number;
  source?: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
  /** Last time an agent or refresh pass re-confirmed this memory. */
  lastConfirmedAt?: string;
  pinned: boolean;
  useCount: number;
  lastUsedAt?: string;
};

export type MemoryInput = {
  text?: string;
  title?: string;
  summary?: string;
  details?: string;
  kind?: MemoryKind | string;
  scope?: MemoryScope | string;
  ownerId?: string;
  tags?: string[];
  confidence?: number;
  source?: string;
};

export type MemorySearchResult = Memory & {
  score: number;
};
