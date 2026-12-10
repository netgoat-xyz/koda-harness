"use client";

/* eslint-disable @next/next/no-img-element */
import { Paperclip } from "lucide-react";
import { memo } from "react";
import { MessageActions } from "@/components/ai/message-actions";
import { MessageAttachments } from "@/components/ai/message-attachments";
import {
  isDuiSurfaceTool,
  lastTextIndex,
  splitMessage,
} from "@/components/ai/message-parts";
import { ThinkingState } from "@/components/ai/thinking";
import { ReasoningBlock as ReasoningTimeline } from "@/components/aicss/ThinkingReasoning";
import { ToolCall } from "@/components/ai/tool-call";
import { DuiText } from "@/components/dui/from-text";
import { DuiFailure, DuiSkeleton, DuiSurface } from "@/components/dui/surface";
import type { DuiSurfaceCollection } from "@/lib/dui/history";
import { collectDuiSurfaces, isDuiResult } from "@/lib/dui/history";
import type { DuiComponentDefinition } from "@/lib/dui/types";
import type {
  ChatMessage,
  ToolPart,
  ToolTask,
} from "@/lib/types";

export const MessageView = memo(function MessageView({
  message,
  isLast = false,
  streaming = false,
  onRegenerate,
  onEdit,
  onDecide,
  onTasksChange,
  onUiAction,
  busyPartId,
  duiSurfaces,
  duiDefinitions,
  uiBusy = false,
}: {
  message: ChatMessage;
  isLast?: boolean;
  streaming?: boolean;
  onRegenerate?: () => void;
  onEdit?: (message: ChatMessage) => void;
  onDecide?: (part: ToolPart, decision: "approved" | "rejected") => void;
  onTasksChange?: (part: ToolPart, tasks: ToolTask[]) => void;
  onUiAction?: (prompt: string) => void;
  busyPartId?: string | null;
  duiSurfaces?: DuiSurfaceCollection;
  duiDefinitions?: DuiComponentDefinition[];
  uiBusy?: boolean;
}) {
  const parts = message.parts?.length
    ? message.parts
    : message.text
      ? [{ type: "text" as const, text: message.text }]
      : [];

  // Tool calls live inside the thought disclosure. Only tools that render the
  // actual answer or need a decision stay in the visible response; everything
  // else (including save_memory) stays on the thought timeline.
  const surfaceCollection = duiSurfaces ?? collectDuiSurfaces([message]);
  const { thought: thoughtParts, content: contentParts } = splitMessage(parts, {
    streaming,
  });
  const thoughtDuration = parts.reduce(
    (total, part) =>
      part.type === "reasoning" ? total + (part.durationMs ?? 0) : total,
    0,
  );
  const thoughtStreaming =
    streaming &&
    !contentParts.some((part) => part.type === "text" && part.text.trim());

  const lastText = lastTextIndex(contentParts);

  if (message.role === "user") {
    return (
      <div className="chat-message group/message flex flex-col items-end gap-1.5">
        <MessageAttachments message={message} />
        {message.text ? (
          <div className="max-w-[84%] rounded-xl rounded-br-sm border border-border/60 bg-secondary/65 px-3.5 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap text-foreground">
            {message.text}
          </div>
        ) : null}
        <MessageActions
          className="opacity-100 sm:opacity-0 sm:group-hover/message:opacity-100"
          onEdit={onEdit ? () => onEdit(message) : undefined}
          role="user"
          text={message.text}
        />
      </div>
    );
  }

  return (
    <article className="group/message chat-turn flex min-w-0 flex-col">
      <div className="min-w-0 pb-1">

        {thoughtParts.length ? (
          <ReasoningTimeline
            durationMs={thoughtDuration || undefined}
            parts={thoughtParts}
            streaming={thoughtStreaming}
          />
        ) : null}

        {contentParts.length ? (
          <div className="flex flex-col gap-2.5">
            {contentParts.map((part, index) => {
              if (part.type === "text") {
                return (
                  <div
                    className="max-w-[68ch] text-[15px]"
                    key={`text-${index}`}
                  >
                    <DuiText
                      definitions={duiDefinitions}
                      onAction={onUiAction}
                      streaming={streaming && index === lastText}
                      text={part.text}
                    />
                    {streaming && index === lastText ? (
                      <span
                        aria-hidden="true"
                        className="agent-caret ms-0.5 inline-block h-3.5 w-[2px] translate-y-[2px] animate-caret-blink rounded-full bg-foreground align-baseline"
                      />
                    ) : null}
                  </div>
                );
              }
              if (part.type === "tool") {
                if (part.name === "render_ui" && isDuiSurfaceTool(part)) {
                  if (part.state === "running") {
                    return <DuiSkeleton key={`${part.id}-${index}`} />;
                  }
                  if (part.state === "error") {
                    return (
                      <DuiFailure
                        key={`${part.id}-${index}`}
                        message={
                          part.error || "The interface could not be built."
                        }
                      />
                    );
                  }
                  if (isDuiResult(part.result)) {
                    const surfaceId = part.result.surfaceId;
                    const firstPartId =
                      surfaceCollection.firstPartBySurface.get(surfaceId);
                    const surface =
                      surfaceCollection.surfaces.get(surfaceId);
                    if (firstPartId && firstPartId !== part.id) {
                      return surface && surface.firstMessageId !== message.id ? (
                        <p
                          className="text-[11px] text-muted-foreground/70"
                          key={`${part.id}-${index}`}
                        >
                          Updated the interface above.
                        </p>
                      ) : null;
                    }
                    if (!surface) {
                      return (
                        <DuiFailure
                          key={`${part.id}-${index}`}
                          message="This interface update had nothing to attach to."
                        />
                      );
                    }
                    return (
                      <DuiSurface
                        definitions={duiDefinitions}
                        disabled={streaming || uiBusy}
                        document={surface.document}
                        key={`${part.id}-${index}`}
                        onPrompt={onUiAction}
                        warnings={surface.warnings}
                      />
                    );
                  }
                }
                return (
                  <ToolCall
                    busyPartId={busyPartId}
                    key={`${part.id}-${index}`}
                    onDecide={onDecide}
                    onUiAction={onUiAction}
                    onTasksChange={onTasksChange}
                    part={part}
                  />
                );
              }
              if (part.type === "image") {
                return (
                  <span
                    className="not-prose my-1 block overflow-hidden rounded-xl border border-border/70 bg-card"
                    key={`image-${index}`}
                  >
                    <img
                      alt={part.alt ?? "Generated image"}
                      className="max-h-[28rem] w-full object-contain"
                      loading="lazy"
                      src={part.src}
                    />
                    {part.caption ? (
                      <span className="block border-t px-3 py-2 text-[11px] text-muted-foreground">
                        {part.caption}
                      </span>
                    ) : null}
                  </span>
                );
              }
              if (part.type === "error") {
                return (
                  <div
                    className="not-prose rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground"
                    key={`error-${index}`}
                  >
                    {part.message}
                  </div>
                );
              }
              return null;
            })}
          </div>
        ) : streaming && !thoughtParts.length ? (
          <ThinkingState />
        ) : null}


        <MessageActions
          canRegenerate={isLast && !streaming}
          className="mt-1.5 h-6 opacity-100 sm:opacity-0 sm:group-hover/message:opacity-100 sm:focus-within:opacity-100"
          onRegenerate={onRegenerate}
          role="assistant"
          text={message.text}
        />

        {message.error &&
        message.status === "error" &&
        !parts.some((part) => part.type === "error") ? (
          <div className="mt-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground">
            {message.error}
          </div>
        ) : null}

        {message.attachments?.length && message.role === "assistant" ? (
          <span className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
            <Paperclip aria-hidden="true" className="size-3" />
            {message.attachments.length} attachment(s)
          </span>
        ) : null}
      </div>
    </article>
  );
});
