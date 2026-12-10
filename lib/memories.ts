import { apiRequest } from "@/lib/api";
import type { Memory, MemoryInput, MemoryScope } from "@/lib/memory-types";

export type { Memory, MemoryInput } from "@/lib/memory-types";

export type MemoryListOptions = {
  scope?: MemoryScope;
  ownerId?: string;
  /** Everything this agent can recall: global + its own single memories. */
  agentId?: string;
};

function memoryQuery(options?: MemoryListOptions) {
  if (!options) return "";
  const params = new URLSearchParams();
  if (options.scope) params.set("scope", options.scope);
  if (options.ownerId) params.set("ownerId", options.ownerId);
  if (options.agentId) params.set("agentId", options.agentId);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function fetchMemories(options?: MemoryListOptions) {
  return apiRequest<{ memories: Memory[] }>(
    `/api/memories${memoryQuery(options)}`,
  );
}

export function addMemory(input: string | MemoryInput) {
  return apiRequest<{ memories: Memory[]; memory?: Memory }>("/api/memories", {
    method: "POST",
    body: JSON.stringify(typeof input === "string" ? { text: input } : input),
  });
}

export function updateMemory(id: string, input: string | MemoryInput) {
  return apiRequest<{ memories: Memory[]; memory?: Memory }>(
    `/api/memories/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(typeof input === "string" ? { text: input } : input),
    },
  );
}

export function removeMemory(id: string) {
  return apiRequest<{ memories: Memory[] }>(`/api/memories/${id}`, {
    method: "DELETE",
  });
}

export type MemoryRefreshResult = {
  ok: boolean;
  added: number;
  updated: number;
  merged: number;
  skipped: number;
  summary: string;
  agentId?: string;
  agentName?: string;
  scannedChats?: number;
  error?: string;
};

export function refreshMemories(input?: { agentId?: string }) {
  return apiRequest<MemoryRefreshResult>("/api/memories/refresh", {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}
