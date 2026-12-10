import { apiRequest } from "@/lib/api";
import type {
  AppSettings,
  Attachment,
  ChatMessage,
  ChatStreamEvent,
  ProviderView,
  ReasoningEffort,
  WebSearchProvider,
} from "@/lib/ai/types";

export type ProviderBundle = {
  providers: ProviderView[];
  app: AppSettings;
};

export function fetchProviders() {
  return apiRequest<ProviderBundle>("/api/providers");
}

export function fetchSettings() {
  return apiRequest<{ settings: AppSettings }>("/api/settings");
}

export type WebSearchStatus = {
  exaConfigured: boolean;
  provider: WebSearchProvider;
};

export function fetchWebSearchStatus() {
  return apiRequest<WebSearchStatus>("/api/web-search");
}

export function testWebSearch(query: string) {
  return apiRequest<{
    engine: "exa" | "duckduckgo";
    results: Array<{ title: string; url: string; snippet: string }>;
    fallbackReason?: string;
  }>("/api/web-search", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

export function saveSettings(patch: Partial<AppSettings>) {
  return apiRequest<{ settings: AppSettings }>("/api/settings", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export function updateProvider(
  id: string,
  patch: {
    enabled?: boolean;
    apiKey?: string | null;
    baseUrl?: string;
    models?: string[];
    defaultModel?: string;
    headers?: Record<string, string>;
  },
) {
  return apiRequest<{ provider: ProviderView }>(`/api/providers/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export type ModelDiscovery = {
  models: string[];
  names: Record<string, string>;
};

export function discoverProviderModels(
  id: string,
  input: { baseUrl?: string; apiKey?: string; persist?: boolean } = {},
) {
  return apiRequest<ModelDiscovery & { provider: ProviderView | null }>(
    `/api/providers/${id}/discover`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

/** Probe an endpoint before saving it. Nothing is persisted by this call. */
export function discoverEndpointModels(input: {
  kind: "openai" | "anthropic";
  baseUrl: string;
  apiKey?: string;
}) {
  return apiRequest<ModelDiscovery>("/api/providers/discover", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function testProvider(
  id: string,
  input: { baseUrl?: string; apiKey?: string; model?: string } = {},
) {
  return apiRequest<{
    ok: boolean;
    latencyMs: number;
    models: string[];
    names?: Record<string, string>;
    provider?: ProviderView;
    error?: string;
  }>(`/api/providers/${id}/test`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function addCustomProvider(input: {
  name: string;
  kind: "openai" | "anthropic";
  baseUrl: string;
  models?: string[];
  defaultModel?: string;
  description?: string;
  apiKey?: string;
}) {
  return apiRequest<{ id: string }>("/api/providers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteProvider(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/providers/${id}`, {
    method: "DELETE",
  });
}

export type ChatRequestBody = {
  text?: string;
  attachments?: Attachment[];
  providerId?: string;
  model?: string;
  effort?: ReasoningEffort;
  temperature?: number;
  toolsEnabled?: boolean;
  regenerate?: boolean;
  editMessageId?: string;
  /** Run an ephemeral agent swarm instead of a single turn. */
  swarm?: boolean;
  /** Minimal skill packs (Office / Frontend / General) for this chat. */
  skillPacks?: string[];
};

export type StreamHandlers = {
  onEvent?: (event: ChatStreamEvent) => void;
};

function parseSseBlock(block: string) {
  let event = "message";
  const data: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    else if (line.startsWith("{")) data.push(line);
  }
  if (!data.length) return null;
  try {
    return {
      event,
      payload: JSON.parse(data.join("\n")) as ChatStreamEvent,
    };
  } catch {
    return null;
  }
}

/**
 * Streams a chat turn over SSE. Resolves with the final persisted message (or
 * the last error) once the server sends `done`.
 */
export async function streamChat(
  url: string,
  body: ChatRequestBody,
  options: StreamHandlers & { signal?: AbortSignal } = {},
): Promise<{ message: ChatMessage | null; error: string | null }> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(body),
    signal: options.signal,
    cache: "no-store",
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(payload.error ?? `Request failed (${response.status})`);
  }
  if (!response.body) {
    throw new Error("The server did not return a stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalMessage: ChatMessage | null = null;
  let lastError: string | null = null;

  const handle = (block: string) => {
    const parsed = parseSseBlock(block);
    if (!parsed) return;
    const event = parsed.payload;
    options.onEvent?.(event);
    if (event.type === "done") {
      finalMessage = event.message;
      lastError = event.message.error ?? lastError;
    } else if (event.type === "error") {
      lastError = event.message;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf("\n\n");
      while (index >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        handle(block);
        index = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handle(buffer);
  } finally {
    reader.releaseLock();
  }

  return { message: finalMessage, error: lastError };
}

export function approveToolCall(
  url: string,
  messageId: string,
  partId: string,
  decision: "approved" | "rejected",
) {
  return apiRequest<{ message: ChatMessage }>(
    `${url}/${encodeURIComponent(messageId)}`,
    {
      method: "POST",
      body: JSON.stringify({ partId, decision }),
    },
  );
}

export function updateTaskList(
  url: string,
  messageId: string,
  partId: string,
  tasks: Array<{ id: string; title: string; status: string }>,
) {
  return apiRequest<{ message: ChatMessage }>(
    `${url}/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ partId, tasks }),
    },
  );
}
