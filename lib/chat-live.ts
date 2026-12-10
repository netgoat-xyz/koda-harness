import type { ChatMessage } from "@/lib/ai/types";

/**
 * A tiny client-side store for in-flight chat streams.
 *
 * Navigating between app routes unmounts ChatView. Keeping the stream here
 * lets it continue in the background; returning to the thread rehydrates the
 * messages and the thinking state immediately.
 */
export type LiveChatSnapshot = {
  messages: ChatMessage[];
  streaming: boolean;
  startedAt: number | null;
  controller: AbortController | null;
  error: string;
  notice: string;
};

type Entry = {
  snapshot: LiveChatSnapshot;
  listeners: Set<() => void>;
};

const entries = new Map<string, Entry>();

function ensure(slug: string): Entry {
  let entry = entries.get(slug);
  if (!entry) {
    entry = {
      snapshot: {
        messages: [],
        streaming: false,
        startedAt: null,
        controller: null,
        error: "",
        notice: "",
      },
      listeners: new Set(),
    };
    entries.set(slug, entry);
  }
  return entry;
}

function publish(entry: Entry, patch: Partial<LiveChatSnapshot>) {
  entry.snapshot = { ...entry.snapshot, ...patch };
  for (const listener of entry.listeners) listener();
}

export function getLiveSnapshot(slug: string): LiveChatSnapshot | null {
  return entries.get(slug)?.snapshot ?? null;
}

export function subscribeLive(slug: string, listener: () => void) {
  const entry = entries.get(slug);
  if (!entry) return () => {};
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

export function setLiveMessages(
  slug: string,
  messages: ChatMessage[],
  patch: Partial<Omit<LiveChatSnapshot, "messages">> = {},
) {
  const entry = ensure(slug);
  // Keep the reference: the owning view treats message arrays as immutable and
  // uses identity to skip echo updates from this store.
  publish(entry, { ...patch, messages });
}

export function setLiveStreaming(
  slug: string,
  streaming: boolean,
  patch: Partial<Omit<LiveChatSnapshot, "messages" | "streaming">> = {},
) {
  const entry = ensure(slug);
  publish(entry, { ...patch, streaming });
}

export function setLiveController(
  slug: string,
  controller: AbortController | null,
) {
  const entry = ensure(slug);
  publish(entry, { controller });
}

export function setLiveStatus(
  slug: string,
  patch: Partial<Pick<LiveChatSnapshot, "error" | "notice">>,
) {
  const entry = entries.get(slug);
  if (!entry) return;
  publish(entry, patch);
}

export function stopLive(slug: string) {
  entries.get(slug)?.snapshot.controller?.abort();
}

export function clearLive(slug: string) {
  entries.delete(slug);
}
