"use client";

import { Check, ChevronDown, Copy, FileDiff as FileDiffIcon, Maximize2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DiffLine = {
  kind: "add" | "remove" | "context" | "meta" | "hunk";
  text: string;
  oldNumber?: number;
  newNumber?: number;
};

function parseDiff(diff: string): DiffLine[] {
  const lines: DiffLine[] = [];
  let oldNumber = 0;
  let newNumber = 0;
  for (const raw of diff.split(/\r?\n/)) {
    if (raw.startsWith("@@")) {
      const match = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      if (match) {
        oldNumber = Number(match[1]);
        newNumber = Number(match[2]);
      }
      lines.push({ kind: "hunk", text: raw });
      continue;
    }
    if (
      raw.startsWith("---") ||
      raw.startsWith("+++") ||
      raw.startsWith("diff ") ||
      raw.startsWith("index ") ||
      raw.startsWith("new file") ||
      raw.startsWith("deleted file")
    ) {
      lines.push({ kind: "meta", text: raw });
      continue;
    }
    if (raw.startsWith("+")) {
      lines.push({
        kind: "add",
        text: raw.slice(1),
        newNumber: newNumber++,
      });
    } else if (raw.startsWith("-")) {
      lines.push({
        kind: "remove",
        text: raw.slice(1),
        oldNumber: oldNumber++,
      });
    } else if (raw.startsWith("\\")) {
      lines.push({ kind: "meta", text: raw });
    } else {
      lines.push({
        kind: "context",
        text: raw.startsWith(" ") ? raw.slice(1) : raw,
        oldNumber: oldNumber++,
        newNumber: newNumber++,
      });
    }
  }
  return lines;
}

export function FileDiff({
  path,
  diff,
  summary,
  className,
  collapsible = true,
}: {
  path: string;
  diff: string;
  summary?: string;
  className?: string;
  collapsible?: boolean;
}) {
  const lines = useMemo(() => parseDiff(diff), [diff]);
  const adds = lines.filter((line) => line.kind === "add").length;
  const removes = lines.filter((line) => line.kind === "remove").length;
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const long = lines.length > 160;
  const visible = showAll || !long ? lines : lines.slice(0, 160);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        `--- a/${path}\n+++ b/${path}\n${diff}`,
      );
      setCopied(true);
    } catch {
      // Clipboard may be unavailable.
    }
  }

  return (
    <div
      className={cn(
        "not-prose overflow-hidden rounded-xl border bg-card shadow-xs/5",
        className,
      )}
      data-slot="file-diff"
    >
      <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2">
        <FileDiffIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[11.5px] text-foreground">{path}</p>
          {summary ? (
            <p className="truncate text-[11px] text-muted-foreground">{summary}</p>
          ) : null}
        </div>
        <Badge size="sm" variant="success">
          +{adds}
        </Badge>
        <Badge size="sm" variant="error">
          −{removes}
        </Badge>
        <Button
          aria-label={copied ? "Copied" : "Copy diff"}
          className="size-7 text-muted-foreground"
          onClick={copy}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
        {collapsible ? (
          <Button
            aria-label={open ? "Collapse diff" : "Expand diff"}
            className="size-7 text-muted-foreground"
            onClick={() => setOpen((current) => !current)}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn("transition-transform duration-200", !open && "-rotate-90")}
            />
          </Button>
        ) : null}
      </div>
      {open ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-mono text-[11.5px] leading-[1.7]">
              <tbody>
                {visible.map((line, index) => (
                  <DiffRow key={index} line={line} />
                ))}
              </tbody>
            </table>
          </div>
          {long && !showAll ? (
            <div className="border-t p-2">
              <Button
                className="w-full text-muted-foreground"
                onClick={() => setShowAll(true)}
                size="sm"
                type="button"
                variant="ghost"
              >
                <Maximize2 aria-hidden="true" />
                Show all {lines.length} lines
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function DiffRow({ line }: { line: DiffLine }) {
  if (line.kind === "hunk") {
    return (
      <tr className="bg-info/6">
        <td className="w-10 select-none border-e border-border/50 px-2 text-right text-muted-foreground/50" />
        <td className="w-10 select-none border-e border-border/50 px-2 text-right text-muted-foreground/50" />
        <td className="px-3 text-info-foreground" colSpan={2}>
          {line.text}
        </td>
      </tr>
    );
  }
  if (line.kind === "meta") {
    return (
      <tr className="text-muted-foreground">
        <td className="w-10 select-none border-e border-border/50 px-2 text-right text-muted-foreground/50" />
        <td className="w-10 select-none border-e border-border/50 px-2 text-right text-muted-foreground/50" />
        <td className="px-3" colSpan={2}>
          {line.text}
        </td>
      </tr>
    );
  }
  return (
    <tr
      className={cn(
        line.kind === "add" && "bg-success/8",
        line.kind === "remove" && "bg-destructive/8",
      )}
    >
      <td className="w-10 select-none border-e border-border/50 px-2 text-right text-[10px] text-muted-foreground/60">
        {line.oldNumber ?? ""}
      </td>
      <td className="w-10 select-none border-e border-border/50 px-2 text-right text-[10px] text-muted-foreground/60">
        {line.newNumber ?? ""}
      </td>
      <td
        className={cn(
          "w-4 select-none px-1 text-center",
          line.kind === "add" && "text-success-foreground",
          line.kind === "remove" && "text-destructive-foreground",
          line.kind === "context" && "text-muted-foreground/40",
        )}
      >
        {line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}
      </td>
      <td
        className={cn(
          "whitespace-pre px-2",
          line.kind === "add" && "text-success-foreground",
          line.kind === "remove" && "text-destructive-foreground",
          line.kind === "context" && "text-foreground/85",
        )}
      >
        {line.text || " "}
      </td>
    </tr>
  );
}
