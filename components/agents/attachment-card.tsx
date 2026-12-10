"use client";

/* eslint-disable @next/next/no-img-element */
import { Download, FileAudio, FileCode, FileText, SquareArrowOutUpRight } from "lucide-react";
import type { Attachment } from "@/lib/types";
import { formatBytes } from "@/lib/agent-groups";
import { cn } from "@/lib/utils";

/**
 * Attachment tiles for the agents thread: a dark file card with type icon,
 * name, size and download / open actions; images render as framed thumbnails.
 */

function FileIcon({ attachment }: { attachment: Attachment }) {
  const className = "size-4";
  if (attachment.kind === "audio") {
    return <FileAudio aria-hidden="true" className={className} />;
  }
  if (/\.(md|mdx|ts|tsx|js|jsx|json|css|html|py|rs|go|sql|yaml|yml)$/i.test(attachment.name)) {
    return <FileCode aria-hidden="true" className={className} />;
  }
  return <FileText aria-hidden="true" className={className} />;
}

function downloadText(attachment: Attachment) {
  const blob = new Blob([attachment.text ?? ""], {
    type: attachment.mimeType || "text/plain",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = attachment.name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function FileCard({ attachment }: { attachment: Attachment }) {
  const href = attachment.dataUrl;
  return (
    <div className="flex w-64 max-w-full items-center gap-2.5 rounded-xl border border-border bg-card p-2.5">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
      >
        <FileIcon attachment={attachment} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-semibold leading-4 text-foreground">
          {attachment.name}
        </span>
        <span className="mt-0.5 block text-[10.5px] leading-3 text-muted-foreground">
          {formatBytes(attachment.size)}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5">
        {href || attachment.kind === "text" ? (
          <a
            aria-label={`Download ${attachment.name}`}
            className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
            href={href ?? "#"}
            onClick={(event) => {
              if (!href) {
                event.preventDefault();
                downloadText(attachment);
              }
            }}
            download={href ? attachment.name : undefined}
            title="Download"
          >
            <Download aria-hidden="true" className="size-3.5" />
          </a>
        ) : null}
        {href ? (
          <a
            aria-label={`Open ${attachment.name} in a new tab`}
            className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
            href={href}
            rel="noreferrer"
            target="_blank"
            title="Open"
          >
            <SquareArrowOutUpRight aria-hidden="true" className="size-3.5" />
          </a>
        ) : null}
      </span>
    </div>
  );
}

export function AttachmentCards({
  attachments,
  className,
}: {
  attachments: Attachment[];
  className?: string;
}) {
  if (!attachments.length) return null;
  return (
    <div className={cn("flex max-w-full flex-wrap gap-2", className)}>
      {attachments.map((attachment) =>
        attachment.kind === "image" && attachment.dataUrl ? (
          <a
            className="block overflow-hidden rounded-xl border border-border bg-card"
            href={attachment.dataUrl}
            key={attachment.id}
            rel="noreferrer"
            target="_blank"
            title={attachment.name}
          >
            <img
              alt={attachment.name}
              className="h-32 w-44 object-cover"
              loading="lazy"
              src={attachment.dataUrl}
            />
          </a>
        ) : (
          <FileCard attachment={attachment} key={attachment.id} />
        ),
      )}
    </div>
  );
}
