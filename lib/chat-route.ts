const PENDING_CHAT_KEY = "koda.pending-chat.";

/** The app shell is mounted under /app; / is the public landing page. */
export const NEW_CHAT_PATH = "/app";
export const CHAT_PATH = "/app/chat";
export const ARTIFACTS_PATH = "/app/artifacts";
export const INBOX_PATH = "/app/inbox";
export const MEMORIES_PATH = "/app/memories";
export const WORKFLOWS_PATH = "/app/workflows";
export const SETTINGS_PATH = "/app/settings";

/** URL for a chat created from the new-chat screen. */
export function chatHref(slug: string) {
  return `${CHAT_PATH}/${slug}`;
}

export type PendingChat = {
  text: string;
  createdAt: number;
  providerId?: string;
  model?: string;
  effort?: "off" | "low" | "medium" | "high" | "max";
  toolsEnabled?: boolean;
  /** Run the first turn as an ephemeral agent swarm. */
  swarm?: boolean;
};

function createChatId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Builds the URL slug for a new chat: URL-safe base64 of `id + date`.
 * `date` is the creation time in epoch milliseconds.
 */
export function createChatSlug(now = Date.now()) {
  const id = createChatId();
  const slug = btoa(`${id}:${now}`)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return { id, createdAt: now, slug };
}

/** Keeps the first message around so the chat route can show it after the redirect. */
export function stashPendingChat(slug: string, chat: PendingChat) {
  try {
    sessionStorage.setItem(PENDING_CHAT_KEY + slug, JSON.stringify(chat));
  } catch {
    // Storage can be unavailable (private mode, blocked cookies). The chat
    // still opens, just without the message that started it.
  }
}

export function peekPendingChat(slug: string): PendingChat | null {
  try {
    const raw = sessionStorage.getItem(PENDING_CHAT_KEY + slug);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingChat>;
    if (
      typeof parsed.text !== "string" ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    return {
      text: parsed.text,
      createdAt: parsed.createdAt,
      providerId:
        typeof parsed.providerId === "string" ? parsed.providerId : undefined,
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      effort:
        parsed.effort === "off" ||
        parsed.effort === "low" ||
        parsed.effort === "medium" ||
        parsed.effort === "high" ||
        parsed.effort === "max"
          ? parsed.effort
          : undefined,
      toolsEnabled:
        typeof parsed.toolsEnabled === "boolean"
          ? parsed.toolsEnabled
          : undefined,
      swarm: typeof parsed.swarm === "boolean" ? parsed.swarm : undefined,
    };
  } catch {
    return null;
  }
}

export function clearPendingChat(slug: string) {
  try {
    sessionStorage.removeItem(PENDING_CHAT_KEY + slug);
  } catch {
    // Ignore storage failures.
  }
}

export function takePendingChat(slug: string): PendingChat | null {
  const pending = peekPendingChat(slug);
  if (pending) clearPendingChat(slug);
  return pending;
}
