import { apiRequest } from "@/lib/api";
import type { Attachment, ChannelRecord, ChannelStreamEvent, ChannelSummary } from "@/lib/types";

export function fetchChannels() {
  return apiRequest<{ channels: ChannelSummary[] }>("/api/channels");
}

export function fetchChannel(id: string) {
  return apiRequest<{ channel: ChannelRecord }>(`/api/channels/${id}`);
}

export function createChannel(input: { name: string; agentIds: string[] }) {
  return apiRequest<{ channel: ChannelRecord }>("/api/channels", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateChannel(
  id: string,
  input: { name?: string; agentIds?: string[] },
) {
  return apiRequest<{ channel: ChannelRecord }>(`/api/channels/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteChannel(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/channels/${id}`, {
    method: "DELETE",
  });
}

function parseBlock(block: string): ChannelStreamEvent | null {
  const data: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    else if (line.startsWith("{")) data.push(line);
  }
  if (!data.length) return null;
  try {
    return JSON.parse(data.join("\n")) as ChannelStreamEvent;
  } catch {
    return null;
  }
}

/**
 * Streams a channel turn. Each event identifies its speaker, so several
 * agents can stream into separate bubbles at the same time.
 */
export async function streamChannelMessage(
  channelId: string,
  input: { text: string; attachments?: Attachment[] },
  options: {
    signal?: AbortSignal;
    onEvent?: (event: ChannelStreamEvent) => void;
  } = {},
) {
  const response = await fetch(`/api/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(input),
    signal: options.signal,
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(payload.error ?? `Request failed (${response.status})`);
  }
  if (!response.body) throw new Error("The server did not return a stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handle = (block: string) => {
    const event = parseBlock(block);
    if (event) options.onEvent?.(event);
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf("\n\n");
      while (index >= 0) {
        handle(buffer.slice(0, index));
        buffer = buffer.slice(index + 2);
        index = buffer.indexOf("\n\n");
      }
    }
    if (buffer.trim()) handle(buffer);
  } finally {
    reader.releaseLock();
  }
}
