import { apiRequest } from "@/lib/api";
import type {
  DuiComponentDefinition,
  DuiToolAction,
} from "@/lib/dui/types";

export function fetchDuiLibrary(owner?: string) {
  const query = owner ? `?owner=${encodeURIComponent(owner)}` : "";
  return apiRequest<{ definitions: DuiComponentDefinition[] }>(
    `/api/ui/components${query}`,
  );
}

export type DuiActionResult = {
  ok: boolean;
  result?: unknown;
  error?: string;
  notice?: string;
};

export function runDuiToolAction(
  action: DuiToolAction,
  values?: Record<string, string | number | boolean | string[] | null>,
) {
  return apiRequest<DuiActionResult>("/api/ui/action", {
    method: "POST",
    body: JSON.stringify({
      action: {
        name: action.name,
        args: action.args ?? {},
      },
      values,
      confirmed: true,
    }),
  });
}
