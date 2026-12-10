import { isChiefOfStaff, type Agent } from "@/lib/types";

/**
 * Shared vocabulary for the agents messenger: sidebar sections, sender tints
 * and the small date/size formats used by the list and the thread.
 */

export type AgentGroup = { id: string; label: string };

const GROUP_DEFS: Array<AgentGroup & { match: RegExp }> = [
  { id: "leadership", label: "Leadership", match: /chief|assistant|office|team lead/ },
  { id: "research", label: "Research & Insights", match: /research|insight|analyst|data|scout/ },
  { id: "docs", label: "Docs & Community", match: /doc|writer|quill|content|communit|announce/ },
  { id: "design", label: "Design & Brand", match: /design|brand|identity|creative/ },
  { id: "engineering", label: "Engineering", match: /engineer|developer|platform|qa|devops|frontend|backend/ },
  { id: "delivery", label: "Delivery", match: /deliver|project|plan|scope|release/ },
  { id: "board", label: "Board", match: /board|advisor|finance|governance|strateg/ },
  { id: "administration", label: "Administration", match: /admin|staff|operations/ },
  { id: "integrations", label: "Integrations", match: /orchestrat|telegram|integration|webhook|bridge/ },
];

export const UNASSIGNED_GROUP: AgentGroup = {
  id: "unassigned",
  label: "Unassigned",
};

export const AGENT_GROUPS: AgentGroup[] = [
  ...GROUP_DEFS.map(({ id, label }) => ({ id, label })),
  UNASSIGNED_GROUP,
];

/** The section an agent belongs to; chief of staff always leads. */
export function groupForAgent(agent: Pick<Agent, "role" | "tags">): AgentGroup {
  if (isChiefOfStaff(agent)) return GROUP_DEFS[0];
  const role = agent.role.toLowerCase();
  const found = GROUP_DEFS.find((group) => group.match.test(role));
  return found ? { id: found.id, label: found.label } : UNASSIGNED_GROUP;
}

/** Stable, plum-friendly tint for a sender name (relays, service headers). */
const SENDER_PALETTE = [
  "#f472b6",
  "#a78bfa",
  "#4ade80",
  "#fbbf24",
  "#38bdf8",
  "#2dd4bf",
  "#fb7185",
];

export function senderColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return SENDER_PALETTE[hash % SENDER_PALETTE.length];
}

/** "Dec 4, 3:29 PM" — thread headers and sender labels. */
export function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Sidebar stamp: time today, "Nov 15" before that. */
export function formatSideDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/** List preview: relay brackets become "Sender: body", whitespace collapses. */
export function previewOf(message: string) {
  const relay =
    /^\[(?:From|Handoff from) ([^\]]+?)(?:\s*·\s*[^\]]+)?\][ \t]*\n?([\s\S]*)$/.exec(
      message,
    );
  const text = relay ? `${relay[1]}: ${relay[2].trim()}` : message;
  return text.replace(/\s+/g, " ").trim();
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "1m 47s" / "12.4s" for the steps readout. */
export function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const seconds = Math.round(ms / 100) / 10;
  return seconds >= 60
    ? `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
    : `${Math.max(0.1, seconds)}s`;
}
