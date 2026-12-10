import { getSettingsFile } from "@/lib/ai/settings";
import { executeTool, TOOL_DEFINITIONS } from "@/lib/ai/tools";
import { actionValue } from "@/lib/dui/normalize";

const MAX_BODY = 40_000;

function summarize(name: string, result: unknown): string {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return "Action completed.";
  }
  const record = result as Record<string, unknown>;
  if (typeof record.error === "string") return record.error;
  if (name === "calculate") {
    return `${String(record.expression ?? "")} = ${String(record.formatted ?? record.value ?? "")}`;
  }
  if (name === "get_current_time") {
    return String(record.local ?? "Current time");
  }
  if (name === "save_memory") {
    return `Saved “${String(record.title ?? "memory")}”.`;
  }
  if (name === "search_memories") {
    const memories = Array.isArray(record.memories) ? record.memories.length : 0;
    return memories
      ? `Found ${memories} ${memories === 1 ? "memory" : "memories"}.`
      : "No matching memories.";
  }
  if (name === "fetch_url") {
    return `Read ${String(record.title ?? record.url ?? "page")}.`;
  }
  if (name === "web_search") {
    const sources = Array.isArray(record.sources) ? record.sources.length : 0;
    return sources
      ? `Found ${sources} ${sources === 1 ? "source" : "sources"}.`
      : "No results found.";
  }
  return "Action completed.";
}

export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_BODY) {
    return Response.json({ error: "Action is too large" }, { status: 413 });
  }
  const body = (() => {
    try {
      return JSON.parse(raw || "{}") as Record<string, unknown>;
    } catch {
      return {};
    }
  })();

  const action =
    body.action && typeof body.action === "object"
      ? (body.action as Record<string, unknown>)
      : {};
  const name = typeof action.name === "string" ? action.name.trim() : "";
  const definition = TOOL_DEFINITIONS.find((tool) => tool.name === name);
  if (!definition) {
    return Response.json({ error: "That action is not available" }, { status: 400 });
  }
  if (definition.approval || name === "render_ui") {
    return Response.json(
      { error: "This action must run through the conversation." },
      { status: 400 },
    );
  }
  if (body.confirmed !== true) {
    return Response.json(
      { error: "This action needs confirmation." },
      { status: 400 },
    );
  }

  const settings = await getSettingsFile();
  if (settings.app.toolPermissions?.[definition.permissionKey] === false) {
    return Response.json(
      { error: `${definition.title} is turned off in Settings` },
      { status: 403 },
    );
  }

  const values =
    body.values && typeof body.values === "object" && !Array.isArray(body.values)
      ? (body.values as Record<string, string | number | boolean | string[] | null>)
      : undefined;
  const args =
    action.args && typeof action.args === "object" && !Array.isArray(action.args)
      ? (actionValue(action.args, values) as Record<string, unknown>)
      : {};

  try {
    const execution = await executeTool(name, args, { scope: "general" });
    if (execution.state === "pending-approval") {
      return Response.json(
        { error: "This action needs approval in the conversation." },
        { status: 409 },
      );
    }
    return Response.json({
      ok: true,
      notice: summarize(name, execution.result),
      result: execution.modelResult ?? execution.result,
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "The action could not finish.",
      },
      { status: 400 },
    );
  }
}
