import {
  normalizeDui,
  normalizeDuiDefinition,
} from "@/lib/dui/normalize";
import {
  listDuiDefinitions,
  saveDuiDefinition,
} from "@/lib/dui/library-server";
import type { DuiScopeId } from "@/lib/dui/types";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const owner = params.get("owner")?.trim() || undefined;
  const definitions = await listDuiDefinitions({ owner });
  return Response.json({ definitions });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    definition?: unknown;
    scope?: "conversation" | "agent" | "global";
    owner?: string;
    scopeId?: DuiScopeId;
  };
  if (!body.definition) {
    return Response.json({ error: "A definition is required" }, { status: 400 });
  }

  try {
    const draft = normalizeDuiDefinition(body.definition);
    const owner = typeof body.owner === "string" ? body.owner.slice(0, 80) : undefined;
    const library = await listDuiDefinitions({ owner });
    const validated = normalizeDui(
      {
        nodes: [{ use: draft.definition.name, props: {} }],
        definitions: [
          {
            ...draft.definition,
            ...(draft.rawTemplate !== undefined
              ? { template: draft.rawTemplate }
              : {}),
          },
          ...library,
        ],
        scope: body.scopeId,
      },
      { definitions: library, scope: body.scopeId },
    );
    const definition =
      validated.document.definitions?.[draft.definition.name] ??
      draft.definition;
    if (draft.definition.mode === "declarative" && !definition.template) {
      return Response.json(
        { error: "The component template has no valid nodes." },
        { status: 400 },
      );
    }
    const saved = await saveDuiDefinition(definition, {
      scope: body.scope ?? "agent",
      owner,
    });
    return Response.json({
      definition: saved.definition,
      persisted: saved.persisted,
      version: saved.version,
      warnings: draft.warnings,
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error
            ? cause.message
            : "The component definition was invalid.",
      },
      { status: 400 },
    );
  }
}
