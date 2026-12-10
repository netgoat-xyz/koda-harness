"use client";

/* eslint-disable @next/next/no-img-element */
import {
  ArrowUpIcon,
  FileAudio,
  FileText,
  MicIcon,
  Paperclip,
  Plus,
  Square,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Composer,
  ComposerActionGroup,
  ComposerActions,
  ComposerInput,
  ComposerSubmit,
  type ComposerValue,
} from "@/components/ui/composer";
import { Spinner } from "@/components/ui/spinner";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The one chat composer. Every conversation surface — normal chats, agent
 * chats, and the new-chat screen — renders this with the same container,
 * input, attachment chips, and action row, so muscle memory transfers
 * between them. Surface-specific controls arrive as slots.
 */

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentIcon(attachment: Attachment) {
  if (attachment.kind === "audio") return FileAudio;
  if (attachment.kind === "text") return FileText;
  return Paperclip;
}

function ComposerChips({
  attachments,
  onRemove,
}: {
  attachments: Attachment[];
  onRemove?: (id: string) => void;
}) {
  if (!attachments.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-3.5 pt-3">
      {attachments.map((attachment) => {
        const FallbackIcon = attachmentIcon(attachment);
        return (
          <span
            className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-1.5 py-1 text-[10.5px] shadow-xs/5"
            key={attachment.id}
          >
            {attachment.kind === "image" && attachment.dataUrl ? (
              <img
                alt=""
                className="size-7 rounded object-cover"
                src={attachment.dataUrl}
              />
            ) : (
              <FallbackIcon
                aria-hidden="true"
                className="size-3 text-muted-foreground"
              />
            )}
            <span className="max-w-36 truncate">{attachment.name}</span>
            <span className="text-muted-foreground/60">
              {formatBytes(attachment.size)}
            </span>
            {onRemove ? (
              <Button
                aria-label={`Remove ${attachment.name}`}
                className="size-5"
                onClick={() => onRemove(attachment.id)}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

export function ChatComposer({
  value,
  onValueChange,
  onSubmit,
  placeholder,
  ariaLabel = "Message",
  disabled,
  inputDisabled,
  dragging,
  busy,
  canSend,
  sendLoading,
  allowEmpty,
  onStop,
  onAttach,
  attachDisabled,
  attachments,
  onRemoveAttachment,
  onVoice,
  voiceDisabled,
  afterPicker,
  contextMeter,
  modelPicker,
  banner,
  error,
  footerNote,
  className,
  textareaRef,
  autoFocus,
}: {
  value: ComposerValue;
  onValueChange: (value: ComposerValue) => void;
  onSubmit: (value: ComposerValue) => void;
  placeholder: string;
  ariaLabel?: string;
  /** Locks the whole composer (closed chat, redirected new chat). */
  disabled?: boolean;
  /** Locks only the textarea (agent is replying). */
  inputDisabled?: boolean;
  /** Files are being dragged over the surface. */
  dragging?: boolean;
  /** Streaming: shows the stop control. */
  busy?: boolean;
  canSend?: boolean;
  /** Shows the loading spinner in the idle send slot. */
  sendLoading?: boolean;
  allowEmpty?: boolean;
  onStop?: () => void;
  onAttach?: () => void;
  attachDisabled?: boolean;
  attachments?: Attachment[];
  onRemoveAttachment?: (id: string) => void;
  onVoice?: () => void;
  voiceDisabled?: boolean;
  /** Surface controls rendered after the model picker (skills, swarm). */
  afterPicker?: ReactNode;
  contextMeter?: ReactNode;
  modelPicker?: ReactNode;
  banner?: ReactNode;
  error?: ReactNode;
  footerNote?: ReactNode;
  className?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  autoFocus?: boolean;
}) {
  const actionBtn =
    "text-muted-foreground transition-colors duration-150 hover:text-foreground";

  return (
    <div className={cn("flex flex-col", className)}>
      {banner}
      {error}
      <Composer
        allowEmpty={allowEmpty}
        className={cn(
          "w-full rounded-xl border border-border/70 bg-card transition-[border-color,box-shadow] focus-within:border-ring/50 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ring)_12%,transparent)]",
          dragging && "border-ring/60",
        )}
        disabled={disabled}
        onValueChange={onValueChange}
        onSubmit={onSubmit}
        value={value}
      >
        <ComposerChips
          attachments={attachments ?? []}
          onRemove={onRemoveAttachment}
        />
        <ComposerInput
          className="px-4 pt-3.5"
          render={
            <textarea
              aria-label={ariaLabel}
              autoFocus={autoFocus}
              className="field-sizing-content max-h-60 min-h-16 w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={inputDisabled}
              placeholder={placeholder}
              ref={textareaRef}
            />
          }
        />
        <ComposerActions className="px-2 pb-2 pt-1">
          <ComposerActionGroup>
            {onAttach ? (
              <Button
                aria-label="Attach files"
                className={actionBtn}
                disabled={attachDisabled}
                onClick={onAttach}
                size="icon"
                type="button"
                variant="ghost"
              >
                <Plus aria-hidden="true" />
              </Button>
            ) : null}
            {afterPicker}
          </ComposerActionGroup>
          <ComposerActionGroup align="end">
            {contextMeter}
            {modelPicker}
            {onVoice ? (
              <Button
                aria-label="Voice input"
                className={actionBtn}
                disabled={voiceDisabled}
                onClick={onVoice}
                size="icon"
                type="button"
                variant="ghost"
              >
                <MicIcon aria-hidden="true" />
              </Button>
            ) : null}
            {busy ? (
              <Button
                aria-label="Stop response"
                className="rounded-full"
                onClick={onStop}
                size="icon"
                type="button"
                variant="secondary"
              >
                <Square aria-hidden="true" />
              </Button>
            ) : canSend ? (
              <ComposerSubmit
                render={
                  <Button
                    aria-label="Send message"
                    className="rounded-full"
                    size="icon"
                  >
                    <ArrowUpIcon aria-hidden="true" />
                  </Button>
                }
              />
            ) : (
              <Button
                aria-label="Send message"
                className="rounded-full"
                disabled
                size="icon"
                type="button"
                variant="secondary"
              >
                {sendLoading ? (
                  <Spinner className="size-4" />
                ) : (
                  <ArrowUpIcon aria-hidden="true" />
                )}
              </Button>
            )}
          </ComposerActionGroup>
        </ComposerActions>
      </Composer>
      {footerNote ? (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[10px] text-muted-foreground/70">
          {footerNote}
        </p>
      ) : null}
    </div>
  );
}
