"use client";

import { Minus, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  conversationTokens,
  estimateTokens,
  formatTokens,
  type ContextStats,
} from "@/lib/ai/context";
import { compactToolArgs, compactToolResult } from "@/lib/ai/history-compact";
import type { ChatMessage } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

type Segment = { label: string; tokens: number; className: string };

/** Real, message-derived composition of the current prompt. */
function breakdown(
  stats: ContextStats,
  messages?: Array<Pick<ChatMessage, "text" | "parts" | "attachments" | "role">>,
): Segment[] {
  const conversation = messages ? conversationTokens(messages) : stats.used;
  const overhead = Math.max(0, stats.used - conversation);

  let user = 0;
  let assistant = 0;
  let tools = 0;
  for (const message of messages ?? []) {
    if (message.role === "user") {
      user += estimateTokens(message.text ?? "") + 4;
      continue;
    }
    assistant += estimateTokens(message.text ?? "") + 4;
    for (const part of message.parts ?? []) {
      if (part.type === "tool") {
        let payload = part.name ?? "";
        try {
          payload += JSON.stringify(
            compactToolArgs(part.name, part.args ?? {}, { history: true }) ?? {},
          );
          if (part.result !== undefined) {
            payload += JSON.stringify(
              compactToolResult(part.name, part.result, { history: true }) ?? "",
            );
          }
        } catch {
          // Ignore unmeasurable payloads.
        }
        tools += estimateTokens(payload);
      }
      // Reasoning is not replayed, so it is not part of the prompt.
    }
  }

  const segments: Segment[] = [
    { label: "System & tools", tokens: overhead, className: "bg-muted-foreground/50" },
  ];
  if (messages) {
    segments.push(
      { label: "You", tokens: user, className: "bg-info" },
      { label: "Assistant", tokens: assistant, className: "bg-chart-4" },
      { label: "Tool calls", tokens: tools, className: "bg-warning" },
    );
  }
  return segments.filter((segment) => segment.tokens > 0);
}

function Bar({
  segments,
  stats,
  className,
}: {
  segments: Segment[];
  stats: ContextStats;
  className?: string;
}) {
  const total = Math.max(1, stats.limit);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-1.5 w-full gap-[2px] overflow-hidden rounded-full bg-muted/50",
        className,
      )}
    >
      {segments.map((segment) => (
        <span
          className={cn("h-full rounded-[2px]", segment.className)}
          key={segment.label}
          style={{ width: `${Math.max(0.6, (segment.tokens / total) * 100)}%` }}
          title={`${segment.label} · ${formatTokens(segment.tokens)}`}
        />
      ))}
    </div>
  );
}

/**
 * Context-window gauge: a segmented usage bar plus a per-category report.
 * Shows how much of the model's window is still available.
 */
export function ContextMeter({
  stats,
  messages,
  onCompact,
  onViewReport,
  compacting = false,
  className,
}: {
  stats: ContextStats;
  messages?: Array<Pick<ChatMessage, "text" | "parts" | "attachments" | "role">>;
  onCompact?: () => void;
  onViewReport?: () => void;
  compacting?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const segments = breakdown(stats, messages);
  const remainingRatio = Math.max(0, Math.min(1, 1 - stats.percent));
  const percentUsed = Math.round(Math.min(1, Math.max(0, stats.percent)) * 100);
  const tone =
    remainingRatio > 0.4
      ? "text-success-foreground"
      : remainingRatio > 0.15
        ? "text-warning-foreground"
        : "text-destructive-foreground";

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <button
            aria-label={`Context: ${percentUsed}% full`}
            className={cn(
              "flex h-7 items-center gap-2 rounded-full border border-border/60 bg-card/80 px-2.5 outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
            type="button"
          />
        }
      >
        <Bar className="w-12" segments={segments} stats={stats} />
        <span className={cn("font-mono text-[10px] font-medium tabular-nums", tone)}>
          {percentUsed}%
        </span>
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80 p-0" sideOffset={8}>
        {/* Header: title · report link, minimize */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <p className="shrink-0 text-[12.5px] font-medium text-foreground">
              Context usage
            </p>
            {onViewReport ? (
              <>
                <span aria-hidden="true" className="text-[11px] text-muted-foreground/50">
                  ·
                </span>
                <button
                  className="truncate rounded-sm text-[12px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={onViewReport}
                  type="button"
                >
                  View report
                </button>
              </>
            ) : null}
          </div>
          <button
            aria-label="Close context usage"
            className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setOpen(false)}
            type="button"
          >
            <Minus aria-hidden="true" className="size-3.5" />
          </button>
        </div>

        {/* Stat line */}
        <div className="flex items-baseline justify-between gap-2 px-4 pt-2">
          <p className={cn("text-[12px] font-medium tabular-nums", tone)}>
            {percentUsed}% full
          </p>
          <p className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
            ~{formatTokens(stats.used)} / {formatTokens(stats.limit)} tokens
          </p>
        </div>
        <div className="px-4 pt-1.5">
          <Bar segments={segments} stats={stats} />
        </div>

        {/* Legend */}
        <ul className="flex flex-col gap-2.5 px-4 pb-3.5 pt-3">
          {segments.map((segment) => (
            <li className="flex items-center gap-2.5" key={segment.label}>
              <span
                aria-hidden="true"
                className={cn("size-2.5 shrink-0 rounded-[3px]", segment.className)}
              />
              <span className="min-w-0 flex-1 truncate text-[12px] text-foreground/85">
                {segment.label}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {formatTokens(segment.tokens)}
              </span>
            </li>
          ))}
          <li className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px] bg-muted/60"
            />
            <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
              Free
            </span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatTokens(stats.remaining)}
            </span>
          </li>
        </ul>

        {onCompact ? (
          <div className="border-t border-border px-3 py-2.5">
            <Button
              className="w-full"
              disabled={compacting}
              loading={compacting}
              onClick={onCompact}
              size="sm"
              type="button"
              variant="outline"
            >
              {compacting ? (
                <RefreshCw aria-hidden="true" />
              ) : (
                <Sparkles aria-hidden="true" />
              )}
              Compact conversation
            </Button>
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}