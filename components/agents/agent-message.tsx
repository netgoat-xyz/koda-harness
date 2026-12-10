"use client";

import {
  ChevronDown,
  CircleX,
  LoaderCircle,
  Sparkle,
  Wrench,
} from "lucide-react";
import { memo, useState, type ReactNode } from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { AttachmentCards } from "@/components/agents/attachment-card";
import { MessageActions } from "@/components/ai/message-actions";
import {
  isDuiSurfaceTool,
  lastTextIndex,
  outreachName,
  outreachParts,
  outreachTargets,
  parseRelay,
  splitMessage,
} from "@/components/ai/message-parts";
import { ThinkingState } from "@/components/ai/thinking";
import { ToolCall } from "@/components/ai/tool-call";
import { DuiText } from "@/components/dui/from-text";
import { DuiFailure, DuiSkeleton, DuiSurface } from "@/components/dui/surface";
import type { DuiSurfaceCollection } from "@/lib/dui/history";
import { collectDuiSurfaces, isDuiResult } from "@/lib/dui/history";
import type { DuiComponentDefinition } from "@/lib/dui/types";
import {
  formatClock,
  formatDuration,
  senderColor,
} from "@/lib/agent-groups";
import type {
  AgentProfile,
  ChatMessage,
  MessagePart,
  ToolPart,
  ToolTask,
} from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * One turn in the agents thread, messenger-style:
 *
 * - A centered service header (status · avatar · name · time · chevron)
 *   collapses the whole turn, like a channel event row.
 * - The speaker's name repeats above the bubble in a stable tint, with the
 *   avatar sitting at the bubble's foot.
 * - Reasoning and quiet tools fold into a "N steps · duration" disclosure.
 * - The agent's own answers fill the indigo bubble; notes relayed from other
 *   agents arrive in the dark incoming bubble under an "Update from" header.
 * - User turns are compact indigo pills with their attachments above.
 */

/** Centered, collapsible event row above a turn. */
function TurnHeader({
  word,
  avatar,
  name,
  nameColor,
  time,
  open,
  onToggle,
}: {
  word: string;
  avatar: ReactNode;
  name: string;
  nameColor?: string;
  time: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      aria-expanded={open}
      className="mx-auto flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onToggle}
      type="button"
    >
      <span className="text-muted-foreground/70">{word}</span>
      {avatar}
      <span
        className="truncate font-medium text-foreground/90"
        style={nameColor ? { color: nameColor } : undefined}
      >
        {name}
      </span>
      <span className="shrink-0 text-muted-foreground/70">{time}</span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "size-3.5 shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none",
          open && "rotate-180",
        )}
      />
    </button>
  );
}

/** One quiet italic line inside the expanded steps timeline. */
function StepLine({
  icon,
  children,
  tone = "muted",
}: {
  icon: ReactNode;
  children: ReactNode;
  tone?: "muted" | "error";
}) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 text-[12.5px] italic leading-relaxed",
        tone === "error" ? "text-destructive-foreground/80" : "text-muted-foreground",
      )}
    >
      <span className="mt-0.5 shrink-0 [&>svg]:size-3.5">{icon}</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function StepsTimeline({
  thought,
  parts,
  busyPartId,
  onDecide,
  onTasksChange,
  onUiAction,
}: {
  thought: ReturnType<typeof splitMessage>["thought"];
  parts: MessagePart[];
  busyPartId?: string | null;
  onDecide?: (part: ToolPart, decision: "approved" | "rejected") => void;
  onTasksChange?: (part: ToolPart, tasks: ToolTask[]) => void;
  onUiAction?: (prompt: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="ag-scroll flex max-h-80 flex-col gap-1.5 overflow-y-auto py-1.5">
      {thought.map((part, index) => {
        if (part.type === "text") {
          return (
            <StepLine
              icon={<Sparkle aria-hidden="true" className="text-info/70" />}
              key={`step-text-${index}`}
            >
              <span className="whitespace-pre-wrap">{part.text}</span>
            </StepLine>
          );
        }
        /* Tool steps stay quiet one-liners; opening one reveals the full
           tool card (output, diffs, replies) without leaving the timeline. */
        const id = part.part.id ?? `step-tool-${index}`;
        const source = parts.find(
          (item): item is ToolPart =>
            item.type === "tool" && item.id === part.part.id,
        );
        const open = openId === id;
        return (
          <div className="flex flex-col" key={id}>
            <button
              aria-expanded={open}
              className={cn(
                "flex items-start gap-2 rounded-md text-left text-[12.5px] italic leading-relaxed outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                part.part.state === "output-error"
                  ? "text-destructive-foreground/80"
                  : "text-muted-foreground",
              )}
              onClick={() => setOpenId(open ? null : id)}
              type="button"
            >
              <span className="mt-0.5 shrink-0 [&>svg]:size-3.5">
                {part.part.state === "running" ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="animate-spin text-info"
                  />
                ) : part.part.state === "output-error" ? (
                  <CircleX aria-hidden="true" className="text-destructive" />
                ) : (
                  <Wrench
                    aria-hidden="true"
                    className="text-muted-foreground/70"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                {(part.part.toolName ?? "tool").replace(/[-_]+/g, " ")}
                {part.part.state === "running" ? "…" : ""}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "mt-0.5 size-3 shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none",
                  open && "rotate-180",
                )}
              />
            </button>
            <div className="ag-collapse" data-open={open}>
              <div className="ag-collapse-inner">
                {source ? (
                  <div className="ps-5.5 pt-1.5 pb-1">
                    <ToolCall
                      busyPartId={busyPartId}
                      onDecide={onDecide}
                      onTasksChange={onTasksChange}
                      onUiAction={onUiAction}
                      part={source}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Fallback sender mark for relays: a tinted initial, not a generic bot. */
function SenderInitial({
  name,
  color,
  small = false,
}: {
  name: string;
  color: string;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold",
        small ? "size-4 text-[8px]" : "size-7 text-[11px]",
      )}
      style={{ backgroundColor: `${color}26`, color }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}



export const AgentMessage = memo(function AgentMessage({
  message,
  agent,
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
  isReply = false,
  backToBack = false,
}: {
  message: ChatMessage;
  agent: AgentProfile;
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
  /** True when this relay answers an outreach this agent made earlier. */
  isReply?: boolean;
  /** True when the previous turn was already agent↔agent traffic. */
  backToBack?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const [stepsUser, setStepsUser] = useState<boolean | null>(null);

  const parts = message.parts?.length
    ? message.parts
    : message.text
      ? [{ type: "text" as const, text: message.text }]
      : [];

  /* ------------------------------ user turn ------------------------------ */
  if (message.role === "user") {
    const relay = parseRelay(message.text);
    if (relay) {
      const color = senderColor(relay.sender);
      const automated =
        relay.sender === "Workflow" || relay.sender === "Lifetime";
      return (
        <article className="chat-turn chat-message group/message flex min-w-0 flex-col gap-1">
          <TurnHeader
            avatar={<SenderInitial color={color} name={relay.sender} small />}
            name={relay.sender}
            nameColor={color}
            onToggle={() => setOpen((current) => !current)}
            open={open}
            time={formatClock(message.createdAt)}
            word={
              relay.sender === "Workflow"
                ? "Scheduled"
                : relay.sender === "Lifetime"
                  ? "On shift"
                  : isReply
                    ? "Update from"
                    : "Message from"
            }
          />
          <div className="ag-collapse" data-open={open}>
            <div className="ag-collapse-inner">
              <div className="flex items-end gap-2.5 pt-1">
                <SenderInitial color={color} name={relay.sender} />
                <div className="min-w-0 max-w-[88%]">
                  <p className="flex items-baseline gap-2 text-[11.5px]">
                    <span className="font-semibold" style={{ color }}>
                      {relay.sender}
                    </span>
                    <span className="text-muted-foreground/70">
                      {automated ? "automation · " : ""}
                      {formatClock(message.createdAt)}
                    </span>
                  </p>
                  <div className="mt-1 rounded-2xl rounded-tl-md border border-border bg-card px-4 py-3 text-[14.5px] leading-relaxed text-foreground">
                    {relay.topic ? (
                      <p className="mb-2 border-s-2 border-border ps-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
                        {relay.topic}
                      </p>
                    ) : null}
                    {relay.body ? (
                      <p className="whitespace-pre-wrap">{relay.body}</p>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </article>
      );
    }
    return (
      <div className="chat-message group/message flex flex-col items-end gap-1.5">
        <AttachmentCards
          attachments={message.attachments ?? []}
          className="justify-end"
        />
        {message.text ? (
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap text-primary-foreground">
            {message.text}
          </div>
        ) : null}
        <MessageActions
          className="h-6 opacity-100 sm:opacity-0 sm:group-hover/message:opacity-100 sm:focus-within:opacity-100"
          onEdit={onEdit ? () => onEdit(message) : undefined}
          role="user"
          text={message.text}
        />
      </div>
    );
  }

  /* ----------------------------- agent turn ------------------------------ */
  const surfaceCollection = duiSurfaces ?? collectDuiSurfaces([message]);
  const { thought, content, reasoningMs } = splitMessage(parts, { streaming });
  const hasSteps = thought.length > 0;
  const stepsOpen = stepsUser ?? streaming;
  const lastText = lastTextIndex(content);
  /* Header semantics: "Informed <recipient>" opens an agent→agent exchange,
     "Messaged" continues one back-to-back; both are agent↔agent only. Plain
     replies to the user carry no service header. Relays carry "Message from"
     or "Update from" depending on whether they answer our outreach. */
  const targets = outreachTargets(message);
  const informed = targets.length > 0;
  const word = streaming
    ? "Working"
    : message.status === "error"
      ? "Failed"
      : informed
        ? backToBack
          ? "Messaged"
          : "Informed"
        : null;
  const exchanges = outreachParts(message);
  const duration = formatDuration(reasoningMs);

  return (
    <article className="chat-turn chat-message flex min-w-0 flex-col gap-1 group/message">
      {word ? (
        <TurnHeader
          avatar={
            informed ? (
              <SenderInitial
                color={senderColor(targets[0])}
                name={targets[0]}
                small
              />
            ) : (
              <AgentAvatar agent={agent} size={16} />
            )
          }
          name={informed ? targets.join(", ") : agent.name}
          nameColor={informed ? senderColor(targets[0]) : undefined}
          onToggle={() => setOpen((current) => !current)}
          open={open}
          time={formatClock(message.createdAt)}
          word={word}
        />
      ) : null}

      <div className="ag-collapse" data-open={open}>
        <div className="ag-collapse-inner">
          <div className="flex items-end gap-2.5 pt-1">
            <AgentAvatar agent={agent} className="mb-1" size={28} />
            <div className="min-w-0 max-w-[88%] flex-1">
              {/* Speaker label in the agent's own tint. */}
              <p className="flex items-baseline gap-2 text-[11.5px]">
                <span
                  className="font-semibold"
                  style={{ color: agent.color }}
                >
                  {agent.name}
                </span>
                <span className="text-muted-foreground/70">
                  {formatClock(message.createdAt)}
                </span>
              </p>

              {/* Steps disclosure: "8 steps · 1m 47s". */}
              {hasSteps ? (
                <>
                  <button
                    aria-expanded={stepsOpen}
                    className="mt-1 flex items-center gap-1.5 rounded-md text-[11.5px] font-medium text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setStepsUser(!stepsOpen)}
                    type="button"
                  >
                    {thought.length} step{thought.length === 1 ? "" : "s"}
                    {duration ? (
                      <span className="font-mono text-[10px] font-normal text-muted-foreground/70">
                        {duration}
                      </span>
                    ) : null}
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-3.5 transition-transform duration-(--duration-fast) motion-reduce:transition-none",
                        stepsOpen && "rotate-180",
                      )}
                    />
                  </button>
                  <div className="ag-collapse" data-open={stepsOpen}>
                    <div className="ag-collapse-inner">
                      <StepsTimeline
                        busyPartId={busyPartId}
                        onDecide={onDecide}
                        onTasksChange={onTasksChange}
                        onUiAction={onUiAction}
                        parts={parts}
                        thought={thought}
                      />
                    </div>
                  </div>
                </>
              ) : null}

              {/* Agent↔agent exchange: what was sent, and the reply that
                  came back, as their own bubbles inside the turn. */}
              {exchanges.length ? (
                <div className="mt-1.5 flex flex-col gap-2.5">
                  {exchanges.map((part) => {
                    const name = outreachName(part);
                    const color = senderColor(name);
                    const args = (part.args ?? {}) as Record<string, unknown>;
                    const result = (part.result ?? {}) as Record<
                      string,
                      unknown
                    >;
                    const sent = String(args.message ?? "").trim();
                    const reply =
                      typeof result.reply === "string"
                        ? result.reply.trim()
                        : "";
                    return (
                      <div className="flex flex-col gap-1" key={part.id}>
                        {sent ? (
                          <>
                            <p className="flex items-baseline gap-2 text-[11.5px]">
                              <span
                                className="font-semibold"
                                style={{ color }}
                              >
                                To {name}
                              </span>
                              {args.topic ? (
                                <span className="truncate text-muted-foreground/70">
                                  {String(args.topic)}
                                </span>
                              ) : null}
                            </p>
                            <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-secondary px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-secondary-foreground">
                              {sent}
                            </div>
                          </>
                        ) : null}
                        {reply ? (
                          <>
                            <p className="flex items-baseline gap-2 text-[11.5px]">
                              <span className="text-muted-foreground/70">
                                Update from
                              </span>
                              <span
                                className="font-semibold"
                                style={{ color }}
                              >
                                {name}
                              </span>
                            </p>
                            <div className="max-w-[85%] rounded-2xl rounded-tl-md border border-border bg-card px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-foreground">
                              {reply}
                            </div>
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* The answer bubble. */}
              <div className="mt-1 rounded-2xl rounded-tl-md bg-secondary px-4 py-3 text-[14.5px] leading-relaxed text-secondary-foreground">
                {message.attachments?.length ? (
                  <AttachmentCards
                    attachments={message.attachments}
                    className="mb-2.5"
                  />
                ) : null}
                {content.length ? (
                  <div className="flex flex-col gap-2.5">
                    {content.map((part, index) => {
                      if (part.type === "text") {
                        return (
                          <div className="max-w-[68ch]" key={`text-${index}`}>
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
                                message={part.error || "The interface could not be built."}
                              />
                            );
                          }
                          if (isDuiResult(part.result)) {
                            const surfaceId = part.result.surfaceId;
                            const firstPartId =
                              surfaceCollection.firstPartBySurface.get(surfaceId);
                            const surface = surfaceCollection.surfaces.get(surfaceId);
                            if (firstPartId && firstPartId !== part.id) {
                              return surface && surface.firstMessageId !== message.id ? (
                                <p
                                  className="text-[11px] text-muted-foreground"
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
                            className="not-prose my-1 block overflow-hidden rounded-xl border border-border bg-card"
                            key={`image-${index}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              alt={part.alt ?? "Generated image"}
                              className="max-h-[28rem] w-full object-contain"
                              loading="lazy"
                              src={part.src}
                            />
                            {part.caption ? (
                              <span className="block border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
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
                ) : streaming ? (
                  <ThinkingState />
                ) : null}

                {message.error &&
                message.status === "error" &&
                !parts.some((part) => part.type === "error") ? (
                  <div className="mt-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground">
                    {message.error}
                  </div>
                ) : null}
              </div>

              <MessageActions
                canRegenerate={isLast && !streaming}
                className="mt-1 h-6 opacity-100 sm:opacity-0 sm:group-hover/message:opacity-100 sm:focus-within:opacity-100"
                onRegenerate={onRegenerate}
                role="assistant"
                text={message.text}
              />
            </div>
          </div>
        </div>
      </div>
    </article>
  );
});
