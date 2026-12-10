"use client";

import { memo, useMemo } from "react";
import { Markdown } from "@/components/ai/markdown";
import { DuiSkeleton, DuiSurface } from "@/components/dui/surface";
import { normalizeDui } from "@/lib/dui/normalize";
import type { DuiComponentDefinition, DuiDocument } from "@/lib/dui/types";
import { cn } from "@/lib/utils";

type Segment =
  | { type: "text"; text: string; key: string }
  | { type: "dui"; document: DuiDocument; key: string }
  | { type: "shaping"; key: string };

const FENCE = /```(?:dui|dui-json|json)?\s*\n?([\s\S]*?)```/gi;
const OPEN_DUI_FENCE = /```(?:dui|dui-json|json)?\s*\n?([\s\S]*)$/i;

function parseDui(body: string, explicit = false): DuiDocument | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const root = parsed as Record<string, unknown>;
    const docValue =
      root.doc && typeof root.doc === "object" && !Array.isArray(root.doc)
        ? root.doc
        : root;
    const doc = docValue as Record<string, unknown>;
    if (!Array.isArray(doc.nodes)) return null;
    const hasNode = doc.nodes.some(
      (node) =>
        node &&
        typeof node === "object" &&
        ("type" in node || "t" in node || "use" in node),
    );
    if (!hasNode) return null;
    const hasVersion =
      doc.v === 2 ||
      doc.v === "2" ||
      doc.v === "2.0" ||
      doc.version === "2" ||
      doc.version === "2.0";
    const hasSurface =
      typeof doc.id === "string" || typeof root.surface === "string";
    const hasOperation = root.op === "show" || root.op === "render";
    if (!explicit && !hasVersion && !hasSurface && !hasOperation) return null;
    const normalized = normalizeDui({
      ...doc,
      ...(typeof root.surface === "string" && !doc.id
        ? { id: root.surface }
        : {}),
    });
    return normalized.document;
  } catch {
    return null;
  }
}

function looksLikeDuiJson(value: string) {
  const trimmed = value.trim();
  return (
    trimmed.startsWith("{") &&
    (trimmed.includes('"nodes"') || trimmed.includes('"doc"')) &&
    trimmed.length > 20
  );
}

function segmentsFor(text: string, streaming: boolean): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  let index = 0;

  for (const match of text.matchAll(FENCE)) {
    const start = match.index ?? 0;
    const body = match[1] ?? "";
    const explicitDui = /```(?:dui|dui-json)\s*\n?/i.test(match[0]);
    const document =
      explicitDui || body.includes('"nodes"') || body.includes('"doc"')
        ? parseDui(body, explicitDui)
        : null;

    if (start > last) {
      segments.push({
        type: "text",
        text: text.slice(last, start),
        key: `text-${index++}`,
      });
    }
    if (document) {
      segments.push({ type: "dui", document, key: `dui-${index++}` });
    } else {
      segments.push({
        type: "text",
        text: match[0],
        key: `text-${index++}`,
      });
    }
    last = start + match[0].length;
  }

  if (last < text.length) {
    segments.push({
      type: "text",
      text: text.slice(last),
      key: `text-${index++}`,
    });
  }

  if (!segments.length) {
    if (looksLikeDuiJson(text)) {
      const document = parseDui(text);
      if (document) return [{ type: "dui", document, key: "dui-raw" }];
    }
    return [{ type: "text", text, key: "text-0" }];
  }

  if (streaming) {
    const open = text.match(OPEN_DUI_FENCE);
    if (open) {
      const body = open[1] ?? "";
      if (body.trim().startsWith("{") && looksLikeDuiJson(body)) {
        const withoutOpen = text.slice(0, text.length - open[0].length);
        return [
          ...(withoutOpen.trim()
            ? [{ type: "text" as const, text: withoutOpen, key: "text-open" }]
            : []),
          { type: "shaping" as const, key: "shaping-dui" },
        ];
      }
    }
  }

  return segments;
}

export const DuiText = memo(function DuiText({
  text,
  onAction,
  streaming = false,
  definitions,
  className,
}: {
  text: string;
  onAction?: (prompt: string) => void;
  streaming?: boolean;
  definitions?: DuiComponentDefinition[];
  className?: string;
}) {
  const segments = useMemo(
    () => segmentsFor(text, streaming),
    [text, streaming],
  );
  return (
    <div className={cn("flex min-w-0 flex-col gap-3", className)}>
      {segments.map((segment) => {
        if (segment.type === "dui") {
          return (
            <DuiSurface
              definitions={definitions}
              document={segment.document}
              key={segment.key}
              onPrompt={onAction}
            />
          );
        }
        if (segment.type === "shaping") {
          return <DuiSkeleton key={segment.key} />;
        }
        return <Markdown content={segment.text} key={segment.key} streaming={streaming} />;
      })}
    </div>
  );
});
