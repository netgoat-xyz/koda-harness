import {
  MEMORY_KINDS,
  MEMORY_SCOPES,
  type MemoryInput,
  type MemoryKind,
  type MemoryScope,
} from "@/lib/memory-types";

const MAX_TITLE = 90;
const MAX_SUMMARY = 900;
const MAX_DETAILS = 8_000;
const MAX_SOURCE = 200;

export function isMemoryKind(value: unknown): value is MemoryKind {
  return (
    typeof value === "string" &&
    (MEMORY_KINDS as readonly string[]).includes(value)
  );
}

export function isMemoryScope(value: unknown): value is MemoryScope {
  return (
    typeof value === "string" &&
    (MEMORY_SCOPES as readonly string[]).includes(value)
  );
}

export function deriveMemoryTitle(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return "Memory";
  const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] ?? clean;
  const firstLine = firstSentence.split(/\n/)[0] ?? firstSentence;
  return firstLine.length > MAX_TITLE
    ? `${firstLine.slice(0, MAX_TITLE - 1).trimEnd()}…`
    : firstLine;
}

export function normalizeTags(tags: unknown) {
  if (!Array.isArray(tags)) return [];
  return [
    ...new Set(
      tags
        .map((tag) => String(tag).trim().toLowerCase().replace(/\s+/g, "-"))
        .filter((tag) => tag.length > 0 && tag.length <= 40)
        .slice(0, 10),
    ),
  ];
}

export function normalizeMemoryInput(input: MemoryInput) {
  const sourceText = typeof input.text === "string" ? input.text.trim() : "";
  const summary = String(input.summary ?? sourceText ?? "").trim();
  const details = String(input.details ?? "").trim();
  const title = String(input.title ?? "").trim() || deriveMemoryTitle(summary);
  const kind = isMemoryKind(input.kind) ? input.kind : "fact";
  const confidence =
    typeof input.confidence === "number" && Number.isFinite(input.confidence)
      ? Math.min(1, Math.max(0, input.confidence))
      : 0.8;
  const tags = normalizeTags(input.tags);
  const source = typeof input.source === "string" ? input.source.trim() : "";
  const scope: MemoryScope = isMemoryScope(input.scope)
    ? input.scope
    : "global";
  const ownerId =
    scope === "single" && typeof input.ownerId === "string"
      ? input.ownerId.trim().slice(0, 80)
      : "";

  if (!summary && !details && !sourceText) {
    throw new Error("Memory needs a summary or text.");
  }
  if (scope === "single" && !ownerId) {
    throw new Error("A single memory needs an owning agent.");
  }

  const compactSummary = (summary || deriveMemoryTitle(details || sourceText)).slice(
    0,
    MAX_SUMMARY,
  );
  const compactDetails = details.slice(0, MAX_DETAILS);
  const text =
    sourceText ||
    [compactSummary, compactDetails].filter(Boolean).join("\n\n");

  return {
    title: title.slice(0, MAX_TITLE),
    summary: compactSummary,
    details: compactDetails,
    text: text.slice(0, MAX_SUMMARY + MAX_DETAILS),
    kind,
    scope,
    ...(ownerId ? { ownerId } : {}),
    tags,
    confidence,
    source: source.slice(0, MAX_SOURCE),
  };
}
