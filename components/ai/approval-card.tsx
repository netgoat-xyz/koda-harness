"use client";

import { ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ToolPart } from "@/lib/ai/types";
import { MEMORY_KIND_LABEL, type MemoryKind } from "@/lib/memory-types";
import { cn } from "@/lib/utils";

function resultOf(part: ToolPart) {
  return part.result && typeof part.result === "object"
    ? (part.result as Record<string, unknown>)
    : {};
}

function memoryProposal(part: ToolPart) {
  if (part.name !== "save_memory") return null;
  const result = resultOf(part);
  const legacyText = typeof result.text === "string" ? result.text : "";
  const title = typeof result.title === "string" ? result.title : "";
  const summary =
    typeof result.summary === "string" && result.summary
      ? result.summary
      : legacyText;
  if (!title && !summary) return null;
  return {
    title: title || summary.slice(0, 90),
    summary,
    details: typeof result.details === "string" ? result.details : "",
    kind: (typeof result.memoryKind === "string"
      ? result.memoryKind
      : "fact") as MemoryKind,
    tags: Array.isArray(result.tags)
      ? result.tags.map((tag) => String(tag)).slice(0, 8)
      : [],
    confidence:
      typeof result.confidence === "number" ? result.confidence : 0.8,
    source: typeof result.source === "string" ? result.source : "",
  };
}

function proposalText(part: ToolPart) {
  const result = resultOf(part);
  if (part.name === "propose_file_change") {
    return typeof result.path === "string" ? result.path : "";
  }
  return "";
}

export function ApprovalCard({
  part,
  onDecide,
  busy = false,
  className,
}: {
  part: ToolPart;
  onDecide?: (decision: "approved" | "rejected") => void;
  busy?: boolean;
  className?: string;
}) {
  const status =
    part.state === "approved"
      ? "approved"
      : part.state === "rejected"
        ? "rejected"
        : "pending";
  const detail = proposalText(part);
  const memory = memoryProposal(part);

  return (
    <div
      className={cn(
        "not-prose overflow-hidden rounded-lg border border-border/60 bg-card/60",
        status === "pending" && "border-l-2 border-l-warning/70",
        status === "approved" && "border-l-2 border-l-success/70",
        status === "rejected" && "border-l-2 border-l-muted-foreground/40",
        className,
      )}
      data-slot="approval-card"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[12.5px] font-semibold text-foreground">
              {status === "pending"
                ? "Approval required"
                : status === "approved"
                  ? "Approved"
                  : "Rejected"}
            </p>
            <span className="font-mono text-[10px] text-muted-foreground/60">
              {part.name === "save_memory"
                ? "memory"
                : part.name === "propose_file_change"
                  ? "file change"
                  : "action"}
            </span>
            {status !== "pending" ? (
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground/60">
                {part.endedAt
                  ? new Date(part.endedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "decided"}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {status === "pending"
              ? part.approvalMessage ||
                (part.name === "save_memory"
                  ? "Koda wants to save this to your workspace memories."
                  : "Koda wants to propose a file change.")
              : status === "approved"
                ? part.name === "save_memory"
                  ? "Saved to workspace memories."
                  : "Stored the proposal. The diff is saved with the chat."
                : "This proposal was dismissed. Nothing was written."}
          </p>
          {memory ? (
            <div className="mt-2 rounded-md border border-border/50 bg-muted/20 p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge size="sm" variant="outline">
                  {MEMORY_KIND_LABEL[memory.kind] ?? "Memory"}
                </Badge>
                {memory.tags.map((tag) => (
                  <span
                    className="rounded bg-muted/40 px-1 py-px font-mono text-[8.5px] text-muted-foreground"
                    key={tag}
                  >
                    {tag}
                  </span>
                ))}
                <span className="ml-auto font-mono text-[9px] tabular-nums text-muted-foreground/60">
                  {Math.round(memory.confidence * 100)}%
                </span>
              </div>
              <p className="mt-1.5 text-[12.5px] font-semibold text-foreground">
                {memory.title}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                {memory.summary}
              </p>
              {memory.details ? (
                <p className="mt-1.5 max-h-24 overflow-y-auto rounded border border-border/50 bg-background/40 p-1.5 text-[10.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {memory.details}
                </p>
              ) : null}
              {memory.source ? (
                <p className="mt-1 truncate font-mono text-[8.5px] text-muted-foreground/50">
                  source: {memory.source}
                </p>
              ) : null}
            </div>
          ) : detail ? (
            <p className="mt-2 rounded-md border border-border/50 bg-muted/20 px-2 py-1.5 font-mono text-[11px] break-words text-foreground">
              {detail}
            </p>
          ) : null}
        </div>
        {status === "pending" && onDecide ? (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              disabled={busy}
              onClick={() => onDecide("rejected")}
              size="sm"
              type="button"
              variant="ghost"
            >
              <X aria-hidden="true" />
              Reject
            </Button>
            <Button
              disabled={busy}
              loading={busy}
              onClick={() => onDecide("approved")}
              size="sm"
              type="button"
            >
              <ShieldCheck aria-hidden="true" />
              Approve
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
