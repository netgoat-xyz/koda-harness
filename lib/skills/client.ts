import { apiRequest } from "@/lib/api";
import type {
  AppSkillView,
  SkillIndexEntry,
  SkillListPayload,
} from "@/lib/skills/types";

export function fetchSkills(fresh = false) {
  return apiRequest<SkillListPayload>(
    `/api/skills${fresh ? "?fresh=1" : ""}`,
  );
}

export function fetchSkill(id: string) {
  return apiRequest<{ skill: SkillIndexEntry & { instructions: string } }>(
    `/api/skills/${encodeURIComponent(id)}`,
  );
}

export function createSkill(input: {
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
}) {
  return apiRequest<{ skill: AppSkillView }>("/api/skills", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateSkill(
  id: string,
  input: {
    name?: string;
    description?: string;
    instructions?: string;
    enabled?: boolean;
  },
) {
  return apiRequest<{ skill: AppSkillView | { ok: boolean; enabled: boolean } }>(
    `/api/skills/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export function deleteSkill(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/skills/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
