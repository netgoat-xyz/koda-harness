import { apiRequest } from "@/lib/api";
import type { Agent, AgentFolder } from "@/lib/types";
import type { Skill } from "@/lib/skills/types";

export function fetchAgents() {
  return apiRequest<{ agents: Agent[]; folders: AgentFolder[] }>("/api/agents");
}

export function fetchAgent(id: string) {
  return apiRequest<{ agent: Agent }>(`/api/agents/${id}`);
}

export function createAgent(input: {
  role: string;
  name: string;
  message?: string;
  color?: string;
  shape?: string;
  systemPrompt?: string;
  temperature?: number;
  effort?: string;
  toolsEnabled?: boolean;
}) {
  return apiRequest<{ agent: Agent }>("/api/agents", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function markAgentRead(id: string) {
  return apiRequest<{ agent: Agent }>(`/api/agents/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ unread: false }),
  });
}

export function updateAgent(
  id: string,
  input: {
    role?: string;
    name?: string;
    message?: string;
    unread?: boolean;
    providerId?: string;
    model?: string;
    systemPrompt?: string;
    temperature?: number;
    effort?: string;
    dreaming?: boolean;
    dreamSchedule?: "daily" | "weekly" | "manual";
    learnedInstructions?: string;
    /** Role tags. "chief-of-staff" marks the coordination agent. */
    tags?: string[];
    container?: { enabled?: boolean; image?: string };
    /** Global app skills attached to this agent. */
    skillIds?: string[];
    lifetime?: {
      enabled?: boolean;
      intervalMinutes?: number;
      brief?: string;
    };
    /** Manual sidebar folder; null removes the agent from its folder. */
    folderId?: string | null;
  },
) {
  return apiRequest<{ agent: Agent }>(`/api/agents/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function createAgentFolder(name: string) {
  return apiRequest<{ folder: AgentFolder }>("/api/agent-folders", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function renameAgentFolder(id: string, name: string) {
  return apiRequest<{ folder: AgentFolder }>(`/api/agent-folders/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function deleteAgentFolder(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/agent-folders/${id}`, {
    method: "DELETE",
  });
}

export function dreamNow(id: string) {
  return apiRequest<{
    ok: boolean;
    added: number;
    updated: number;
    merged: number;
    skipped: number;
    summary: string;
    instructions?: string;
    skillsAdded?: number;
    skillsUpdated?: number;
    error?: string;
  }>(`/api/agents/${id}/dream`, { method: "POST" });
}

export function wakeLifetime(id: string) {
  return apiRequest<{
    ok: boolean;
    status: "idle" | "acted" | "error" | "skipped";
    summary: string;
    agent: Agent;
  }>(`/api/agents/${id}/lifetime`, { method: "POST" });
}

export function deleteAgent(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/agents/${id}`, { method: "DELETE" });
}

export function sendAgentMessage(id: string, text: string) {
  return apiRequest<{ agent: Agent }>(`/api/agents/${id}/messages`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

/* ------------------------------ workstation ------------------------------- */

export type WorkstationStatus = {
  key: string;
  driver: "docker" | "local" | "unavailable";
  image: string;
  persistent: boolean;
  running: boolean;
  enabled?: boolean;
  lastUsedAt?: string;
  idleTtlMs: number;
  expiresAt?: string;
  error?: string;
};

export function fetchWorkstation(id: string) {
  return apiRequest<{ status: WorkstationStatus }>(
    `/api/agents/${id}/workstation`,
  );
}

export function workstationAction(id: string, action: "start" | "stop") {
  return apiRequest<{ status: WorkstationStatus }>(
    `/api/agents/${id}/workstation`,
    { method: "POST", body: JSON.stringify({ action }) },
  );
}

/* ------------------------------- agent skills ------------------------------ */

export type AgentSkillsView = {
  attached: Skill[];
  authored: Skill[];
  available: Skill[];
};

export function fetchAgentSkills(id: string) {
  return apiRequest<{ skills: AgentSkillsView }>(`/api/agents/${id}/skills`);
}

export function createAgentSkill(
  id: string,
  input: { name: string; description?: string; instructions: string },
) {
  return apiRequest<{ skill: Skill }>(`/api/agents/${id}/skills`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function attachAgentSkills(
  id: string,
  input: { attach?: string[]; detach?: string[] },
) {
  return apiRequest<{ agent: { id: string; skillIds: string[] } }>(
    `/api/agents/${id}/skills`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function deleteAgentSkill(id: string, skillId: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/agents/${id}/skills?skillId=${encodeURIComponent(skillId)}`,
    { method: "DELETE" },
  );
}
