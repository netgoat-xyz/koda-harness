"use client";

import {
  Check,
  Copy,
  MoreHorizontal,
  Reply,
  Smile,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const FEEDBACK_PRESETS = ["Helpful", "Clear", "Accurate", "Not helpful", "Incorrect"];

const ICON_BTN = "size-7 rounded-md p-0 text-muted-foreground hover:text-foreground";
const MENU_ITEM =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50";

export function MessageActionBar({
  text,
  canRegenerate = false,
  onRegenerate,
  onFeedback,
  providerName,
  className,
}: {
  text: string;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  onFeedback?: (feedback: string) => void;
  providerName?: string;
  className?: string;
}) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const castVote = (value: "up" | "down") => {
    const next = vote === value ? null : value;
    setVote(next);
    if (next) onFeedback?.(next);
  };

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Button
        aria-label="Good response"
        className={cn(ICON_BTN, vote === "up" && "bg-accent text-foreground")}
        onClick={() => castVote("up")}
        size="sm"
        title="Good response"
        type="button"
        variant="ghost"
      >
        <ThumbsUp aria-hidden className="size-3.5" />
      </Button>
      <Button
        aria-label="Bad response"
        className={cn(ICON_BTN, vote === "down" && "bg-accent text-foreground")}
        onClick={() => castVote("down")}
        size="sm"
        title="Bad response"
        type="button"
        variant="ghost"
      >
        <ThumbsDown aria-hidden className="size-3.5" />
      </Button>
      <Button
        aria-label="Copy response"
        className={ICON_BTN}
        onClick={copy}
        size="sm"
        title={copied ? "Copied" : "Copy"}
        type="button"
        variant="ghost"
      >
        {copied ? (
          <Check aria-hidden className="size-3.5 text-success-foreground" />
        ) : (
          <Copy aria-hidden className="size-3.5" />
        )}
      </Button>

      <Popover onOpenChange={setFeedbackOpen} open={feedbackOpen}>
        <PopoverTrigger
          render={
            <Button
              aria-label="Give feedback"
              className={cn(ICON_BTN, feedbackSent && "bg-accent text-foreground")}
              size="sm"
              title="Give feedback"
              type="button"
              variant="ghost"
            />
          }
        >
          <Smile aria-hidden className="size-3.5" />
        </PopoverTrigger>
        <PopoverPopup className="w-60 p-2">
          <p className="px-1 pb-1.5 text-xs font-medium text-foreground">
            How was this response?
          </p>
          <div className="flex flex-wrap gap-1">
            {FEEDBACK_PRESETS.map((preset) => (
              <button
                className="rounded-full border border-border/60 bg-muted px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                key={preset}
                onClick={() => {
                  onFeedback?.(preset.toLowerCase());
                  setFeedbackSent(true);
                  setFeedbackOpen(false);
                }}
                type="button"
              >
                {preset}
              </button>
            ))}
          </div>
        </PopoverPopup>
      </Popover>

      {onRegenerate ? (
        <Button
          aria-label="Regenerate response"
          className={ICON_BTN}
          disabled={!canRegenerate}
          onClick={onRegenerate}
          size="sm"
          title="Regenerate"
          type="button"
          variant="ghost"
        >
          <Reply aria-hidden className="size-3.5" />
        </Button>
      ) : null}

      <Popover onOpenChange={setMoreOpen} open={moreOpen}>
        <PopoverTrigger
          render={
            <Button
              aria-label="More actions"
              className={ICON_BTN}
              size="sm"
              title="More"
              type="button"
              variant="ghost"
            />
          }
        >
          <MoreHorizontal aria-hidden className="size-3.5" />
        </PopoverTrigger>
        <PopoverPopup className="w-44 p-1">
          <button
            className={MENU_ITEM}
            onClick={() => {
              copy();
              setMoreOpen(false);
            }}
            type="button"
          >
            <Copy aria-hidden className="size-3.5" />
            Copy text
          </button>
          {onRegenerate ? (
            <button
              className={MENU_ITEM}
              disabled={!canRegenerate}
              onClick={() => {
                onRegenerate();
                setMoreOpen(false);
              }}
              type="button"
            >
              <Reply aria-hidden className="size-3.5" />
              Regenerate
            </button>
          ) : null}
          {providerName ? (
            <p className="mt-1 border-t border-border px-2 pt-1.5 pb-0.5 text-[10px] text-muted-foreground/70">
              via {providerName}
            </p>
          ) : null}
        </PopoverPopup>
      </Popover>
    </div>
  );
}