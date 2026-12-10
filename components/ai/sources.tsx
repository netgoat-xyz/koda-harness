"use client";

import { ExternalLink } from "lucide-react";
import { memo } from "react";
import type { MessagePart, ToolSource } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export const SourceList = memo(function SourceList({
  sources,
  className,
  title = "Sources",
}: {
  sources: ToolSource[];
  className?: string;
  title?: string;
}) {
  if (!sources.length) return null;
  return (
    <div className={cn("not-prose", className)} data-slot="sources">
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
        {title}
      </p>
      <ol className="divide-y divide-border/50 overflow-hidden rounded-md border border-border/50">
        {sources.map((source, index) => (
          <li key={`${source.url}-${index}`}>
            <a
              className="group/source flex items-center gap-2.5 px-2.5 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
              href={source.url}
              rel="noreferrer noopener"
              target="_blank"
              title={source.snippet || source.url}
            >
              <span className="w-4 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/60">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {source.title || hostOf(source.url)}
              </span>
              <span className="hidden max-w-[10rem] shrink-0 truncate font-mono text-[10px] text-muted-foreground/60 sm:inline">
                {hostOf(source.url)}
              </span>
              <ExternalLink
                aria-hidden="true"
                className="size-3 shrink-0 opacity-0 transition-opacity group-hover/source:opacity-60"
              />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
});

export function collectSources(parts: MessagePart[]) {
  const map = new Map<string, ToolSource>();
  for (const part of parts) {
    if (part.type !== "tool") continue;
    const result =
      part.result && typeof part.result === "object"
        ? (part.result as Record<string, unknown>)
        : {};
    if (Array.isArray(result.sources)) {
      for (const raw of result.sources as ToolSource[]) {
        if (raw?.url && !map.has(raw.url)) {
          map.set(raw.url, {
            title: raw.title || hostOf(raw.url),
            url: raw.url,
            snippet: raw.snippet,
          });
        }
      }
    }
  }
  return [...map.values()];
}
