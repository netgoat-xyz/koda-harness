import { apiRequest } from "@/lib/api";
import type { ChatSummary, Project } from "@/lib/types";

export type ProjectWithChats = Project & { chats: ChatSummary[] };

export function fetchProjects(workspace?: string) {
  const url = workspace
    ? `/api/projects?workspace=${encodeURIComponent(workspace)}`
    : "/api/projects";
  return apiRequest<{ projects: ProjectWithChats[] }>(url);
}

export function createProject(input: { name: string; workspace?: string }) {
  return apiRequest<{ project: Project }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteProject(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/projects/${id}`, {
    method: "DELETE",
  });
}

export function reorderProjects(workspace: string | undefined, ids: string[]) {
  return apiRequest<{ ok: boolean }>("/api/projects/reorder", {
    method: "POST",
    body: JSON.stringify({ workspace, ids }),
  });
}
