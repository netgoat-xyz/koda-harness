import type { ChatMessage, ToolPart } from "@/lib/ai/types";
import type {
  DuiComponentDefinition,
  DuiDocument,
  DuiPatch,
  DuiSurfaceState,
  DuiToolResult,
} from "@/lib/dui/types";
import {
  applyDuiPatches,
  estimateDuiTokens,
} from "@/lib/dui/normalize";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function isDuiResult(value: unknown): value is DuiToolResult {
  const record = asRecord(value);
  return record.kind === "dui" && typeof record.surfaceId === "string";
}

export function isDuiSurfacePart(part: ToolPart): boolean {
  if (part.name !== "render_ui") return false;
  if (part.state === "error") return true;
  if (part.state === "running") {
    const op = asRecord(part.args).op;
    return (
      op === undefined ||
      op === "show" ||
      op === "render" ||
      op === "patch" ||
      op === "compose"
    );
  }
  return isDuiResult(part.result);
}

export type DuiSurfaceCollection = {
  surfaces: Map<string, DuiSurfaceState>;
  firstPartBySurface: Map<string, string>;
  partToSurface: Map<string, string>;
};

function appendWarnings(target: string[], next: string[] | undefined) {
  for (const warning of next ?? []) {
    if (!target.includes(warning)) target.push(warning);
  }
}

/**
 * Replays every render_ui result in the conversation. Patches apply to the
 * surface with the same id, including surfaces created in earlier messages, so
 * updates do not duplicate the interface.
 */
export function collectDuiSurfaces(
  messages: ChatMessage[],
): DuiSurfaceCollection {
  const surfaces = new Map<string, DuiSurfaceState>();
  const firstPartBySurface = new Map<string, string>();
  const partToSurface = new Map<string, string>();

  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type !== "tool" || part.name !== "render_ui") continue;
      if (!isDuiResult(part.result)) continue;
      const result = part.result;
      const surfaceId = result.surfaceId || "main";
      partToSurface.set(part.id, surfaceId);

      if (result.document) {
        const existing = surfaces.get(surfaceId);
        let document: DuiDocument = result.document;
        const warnings: string[] = [...(result.warnings ?? [])];
        if (result.op === "patch" && result.patch?.length) {
          const applied = applyDuiPatches(document, result.patch as DuiPatch[]);
          document = applied.document;
          appendWarnings(warnings, applied.warnings);
        }
        const state: DuiSurfaceState = {
          id: surfaceId,
          document,
          firstMessageId:
            result.op === "patch" && existing
              ? existing.firstMessageId
              : message.id,
          firstPartId:
            result.op === "patch" && existing ? existing.firstPartId : part.id,
          warnings: existing ? [...existing.warnings] : [],
          tokenEstimate: estimateDuiTokens(document),
        };
        appendWarnings(state.warnings, warnings);
        surfaces.set(surfaceId, state);
        if (result.op !== "patch" || !existing) {
          firstPartBySurface.set(surfaceId, part.id);
        }
        continue;
      }

      if (result.patch?.length) {
        const existing = surfaces.get(surfaceId);
        if (!existing) continue;
        const applied = applyDuiPatches(existing.document, result.patch);
        const state: DuiSurfaceState = {
          ...existing,
          document: applied.document,
          warnings: [...existing.warnings],
          tokenEstimate: estimateDuiTokens(applied.document),
        };
        appendWarnings(state.warnings, result.warnings);
        appendWarnings(state.warnings, applied.warnings);
        surfaces.set(surfaceId, state);
      }
    }
  }

  return { surfaces, firstPartBySurface, partToSurface };
}

/** Custom definitions registered during this conversation. */
export function collectDuiDefinitions(
  messages: ChatMessage[],
): DuiComponentDefinition[] {
  const definitions = new Map<string, DuiComponentDefinition>();
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type !== "tool" || part.name !== "render_ui") continue;
      const result = asRecord(part.result);
      if (result.kind !== "dui-definition") continue;
      const definition = asRecord(result.definition);
      if (typeof definition.name !== "string") continue;
      const normalized = definition as unknown as DuiComponentDefinition;
      const existing = definitions.get(normalized.name.toLowerCase());
      if (!existing || existing.version <= normalized.version) {
        definitions.set(normalized.name.toLowerCase(), normalized);
      }
    }
  }
  return [...definitions.values()];
}

const resultIds = new WeakMap<object, number>();
let nextResultId = 1;

function resultReference(value: unknown): string {
  if (value && (typeof value === "object" || typeof value === "function")) {
    const object = value as object;
    let id = resultIds.get(object);
    if (!id) {
      id = nextResultId++;
      resultIds.set(object, id);
    }
    return String(id);
  }
  return String(value ?? "");
}

/** Stable signature for memoizing the replay when only text is streaming. */
export function duiPartsSignature(messages: ChatMessage[]): string {
  const fields: string[] = [];
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type !== "tool" || part.name !== "render_ui") continue;
      fields.push(
        `${part.id}:${part.state}:${resultReference(part.result)}`,
      );
    }
  }
  return fields.join("|");
}
