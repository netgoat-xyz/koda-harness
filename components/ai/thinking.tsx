"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Markdown } from "@/components/ai/markdown";
import { Orb, type OrbVariant } from "@/components/ai/orb";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/**
 * Calm working indicator: a single pulsing dot plus a stable label and an
 * optional elapsed readout. No gradient shimmer, no rotating whimsical verbs.
 */
export function ThinkingState({
  text,
  className,
  dots = false,
}: {
  text?: string;
  className?: string;
  dots?: boolean;
}) {
  const label = text ?? "Working";
  return (
    <span
      aria-label={label}
      aria-live="polite"
      className={cn("inline-flex items-center gap-2", className)}
      role="status"
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-info motion-safe:animate-pulse"
      />
      <span className="font-medium text-muted-foreground">{label}</span>
      {dots ? (
        <span aria-hidden="true" className="flex items-center gap-0.5">
          {[0, 1, 2].map((dot) => (
            <span
              className="size-0.5 rounded-full bg-muted-foreground/70 motion-safe:animate-[thinking-dot_1.1s_ease-in-out_infinite]"
              key={dot}
              style={{ animationDelay: `${dot * 120}ms` }}
            />
          ))}
        </span>
      ) : null}
    </span>
  );
}

export function ThinkingIndicator({
  label = "Working",
  startedAt,
  orb = "mono",
  className,
}: {
  label?: string;
  startedAt?: number;
  orb?: OrbVariant;
  className?: string;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const update = () => setElapsed(Math.max(0, Date.now() - startedAt));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 text-sm text-muted-foreground",
        className,
      )}
    >
      <Orb active size={14} variant={orb} />
      <span className="font-medium">{label}</span>
      {startedAt ? (
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground/70">
          {formatDuration(elapsed)}
        </span>
      ) : null}
    </div>
  );
}

export function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

/**
 * Reasoning as a marginal transcript: a quiet mono header and a left-rule
 * body, collapsed unless streaming or opened. No shimmer, no glow.
 */
export function ReasoningBlock({
  text,
  durationMs,
  streaming = false,
  tools,
  toolCount = 0,
  className,
}: {
  text: string;
  durationMs?: number;
  streaming?: boolean;
  tools?: ReactNode;
  toolCount?: number;
  className?: string;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? streaming;

  const label = streaming
    ? text
      ? "Thinking"
      : "Using tools"
    : text
      ? durationMs
        ? `Thought for ${formatDuration(durationMs)}`
        : "Thought process"
      : toolCount
        ? `Used ${toolCount} tool${toolCount === 1 ? "" : "s"}`
        : "Thought process";

  return (
    <Collapsible
      className={cn("not-prose w-full", className)}
      onOpenChange={setUserOpen}
      open={open}
    >
      <CollapsibleTrigger className="group/reasoning flex items-center gap-2 rounded-md py-1 text-left font-mono text-[11px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background">
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            streaming ? "bg-info motion-safe:animate-pulse" : "bg-muted-foreground/50",
          )}
        />
        <span className="truncate">{label}</span>
        {toolCount ? (
          <span className="tabular-nums text-muted-foreground/60">
            · {toolCount} tool{toolCount === 1 ? "" : "s"}
          </span>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="mt-1 mb-1 border-s border-border ps-3">
          {text ? (
            <Markdown
              className="text-[13px] text-muted-foreground [&_p]:text-[13px] [&_p]:leading-relaxed [&_li]:text-[13px]"
              compact
              content={text}
            />
          ) : null}
          {tools ? (
            <div
              className={cn(
                "flex flex-col gap-1.5",
                text && "mt-2 border-t border-border/60 pt-2",
              )}
            >
              {tools}
            </div>
          ) : null}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
