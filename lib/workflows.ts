import { apiRequest } from "@/lib/api";
import type { Workflow, WorkflowCadence } from "@/lib/types";

/**
 * Client helpers for scheduled agent work. Dates cross the wire as ISO
 * strings; the server decides the next occurrence.
 */

export function fetchWorkflows() {
  return apiRequest<{ workflows: Workflow[] }>("/api/workflows");
}

export type WorkflowInput = {
  name?: string;
  instructions?: string;
  agentId?: string;
  cadence?: WorkflowCadence;
  everyMinutes?: number;
  runAt?: string;
  enabled?: boolean;
};

export function createWorkflow(input: WorkflowInput) {
  return apiRequest<{ workflow: Workflow }>("/api/workflows", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateWorkflow(id: string, input: WorkflowInput) {
  return apiRequest<{ workflow: Workflow }>(`/api/workflows/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteWorkflow(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/workflows/${id}`, {
    method: "DELETE",
  });
}

export function runWorkflowNow(id: string) {
  return apiRequest<{
    ok: boolean;
    status: string;
    summary: string;
    workflow: Workflow | null;
  }>(`/api/workflows/${id}/run`, { method: "POST" });
}

export function cadenceText(cadence: WorkflowCadence, everyMinutes?: number) {
  if (cadence === "once") return "Once";
  if (cadence === "hourly") return "Every hour";
  if (cadence === "daily") return "Every day";
  if (cadence === "weekly") return "Every week";
  const minutes = Math.min(10_080, Math.max(15, Math.floor(everyMinutes ?? 60)));
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "Every day" : `Every ${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "Every hour" : `Every ${hours} hours`;
  }
  return `Every ${minutes} min`;
}

export function nextRunText(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "not scheduled";
  const now = Date.now();
  const delta = date.getTime() - now;
  if (delta <= 0) return "due now";
  if (delta < 60 * 60 * 1000) {
    return `in ${Math.max(1, Math.round(delta / 60_000))} min`;
  }
  if (delta < 24 * 60 * 60 * 1000) {
    return `in ${Math.round(delta / (60 * 60 * 1000))} h`;
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function cadenceShort(cadence: WorkflowCadence, everyMinutes?: number) {
  return cadenceText(cadence, everyMinutes).replace(/^Every /, "");
}
