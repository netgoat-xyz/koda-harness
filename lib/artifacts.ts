import { apiRequest } from "@/lib/api";
import type { Artifact, ArtifactGroup } from "@/lib/types";

export type ArtifactDetail = Artifact & {
  content?: string;
};

export type ArtifactBundle = {
  artifacts: Artifact[];
  groups: ArtifactGroup[];
};

export function fetchArtifacts(workspace?: string) {
  const params = workspace
    ? new URLSearchParams({ workspace }).toString()
    : "";
  return apiRequest<ArtifactBundle>(`/api/artifacts${params ? `?${params}` : ""}`);
}

export function fetchArtifact(id: string) {
  return apiRequest<{ artifact: ArtifactDetail }>(`/api/artifacts/${id}`);
}

export function createArtifact(input: {
  workspace?: string;
  title: string;
  kind?: string;
  description?: string;
  language?: string;
  content?: string;
  groupId?: string;
}) {
  return apiRequest<{ artifact: Artifact }>("/api/artifacts", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateArtifact(
  id: string,
  patch: {
    title?: string;
    kind?: string;
    groupId?: string | null;
    starred?: boolean;
    description?: string;
    content?: string;
  },
) {
  return apiRequest<{ artifact: Artifact }>(`/api/artifacts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function deleteArtifact(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/artifacts/${id}`, {
    method: "DELETE",
  });
}

export function reorderArtifacts(workspace: string | undefined, ids: string[]) {
  return apiRequest<{ ok: boolean }>("/api/artifacts/reorder", {
    method: "POST",
    body: JSON.stringify({ workspace, ids }),
  });
}

export function createArtifactGroup(workspace: string | undefined, name: string) {
  return apiRequest<{ group: ArtifactGroup }>("/api/artifacts/groups", {
    method: "POST",
    body: JSON.stringify({ workspace, name }),
  });
}

export function renameArtifactGroup(id: string, name: string) {
  return apiRequest<{ group: ArtifactGroup }>(`/api/artifacts/groups/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function deleteArtifactGroup(id: string) {
  return apiRequest<{ ok: boolean; moved: number; deleted: number }>(
    `/api/artifacts/groups/${id}`,
    { method: "DELETE" },
  );
}
