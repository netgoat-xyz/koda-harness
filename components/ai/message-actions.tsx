"use client";

import { Check, Copy, Pencil, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function MessageActions({
  text,
  role,
  canRegenerate = false,
  onRegenerate,
  onEdit,
  className,
}: {
  text: string;
  role: "user" | "assistant";
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  onEdit?: () => void;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard can be blocked.
    }
  }

  return (
    <div
      className={cn(
        "flex items-center gap-0.5 text-muted-foreground opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100",
        className,
      )}
      data-slot="message-actions"
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={copied ? "Copied" : "Copy message"}
              className="size-6 text-muted-foreground hover:text-foreground"
              onClick={copy}
              size="icon-xs"
              type="button"
              variant="ghost"
            />
          }
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </TooltipTrigger>
        <TooltipPopup>{copied ? "Copied" : "Copy"}</TooltipPopup>
      </Tooltip>
      {role === "assistant" && canRegenerate && onRegenerate ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Regenerate response"
                className="size-6 text-muted-foreground hover:text-foreground"
                onClick={onRegenerate}
                size="icon-xs"
                type="button"
                variant="ghost"
              />
            }
          >
            <RefreshCw aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>Regenerate</TooltipPopup>
        </Tooltip>
      ) : null}
      {role === "user" && onEdit ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Edit message"
                className="size-6 text-muted-foreground hover:text-foreground"
                onClick={onEdit}
                size="icon-xs"
                type="button"
                variant="ghost"
              />
            }
          >
            <Pencil aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>Edit</TooltipPopup>
        </Tooltip>
      ) : null}
    </div>
  );
}
