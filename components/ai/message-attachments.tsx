"use client";

/* eslint-disable @next/next/no-img-element */
import { FileText } from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Attachment chips for one message; shared by both message views. */
export function MessageAttachments({
  message,
  align = "start",
  className,
}: {
  message: ChatMessage;
  align?: "start" | "end";
  className?: string;
}) {
  const attachments = message.attachments ?? [];
  if (!attachments.length) return null;
  return (
    <div
      className={cn(
        "flex max-w-full flex-wrap gap-1.5",
        align === "end" && "justify-end",
        className,
      )}
    >
      {attachments.map((attachment) =>
        attachment.kind === "image" && attachment.dataUrl ? (
          <a
            className="group/attachment relative overflow-hidden rounded-lg border border-border/70 bg-card"
            href={attachment.dataUrl}
            key={attachment.id}
            rel="noreferrer"
            target="_blank"
            title={attachment.name}
          >
            <img
              alt={attachment.name}
              className="size-20 object-cover transition-transform duration-300 group-hover/attachment:scale-105"
              src={attachment.dataUrl}
            />
          </a>
        ) : (
          <span
            className="flex max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2 py-1 text-[10.5px] text-muted-foreground"
            key={attachment.id}
          >
            <FileText aria-hidden="true" className="size-3" />
            <span className="max-w-40 truncate">{attachment.name}</span>
          </span>
        ),
      )}
    </div>
  );
}
