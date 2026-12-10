"use client";

import {
  ArrowLeft,
  Check,
  Hash,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { AgentMessage } from "@/components/agents/agent-message";
import { ChatComposer } from "@/components/ai/chat-composer";
import { ThinkingState } from "@/components/ai/thinking";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  type ComposerValue,
  getComposerText,
} from "@/components/ui/composer";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { approveToolCall, updateTaskList } from "@/lib/ai-client";
import { announce, AGENTS_UPDATED, CHANNELS_UPDATED } from "@/lib/app-events";
import { senderColor } from "@/lib/agent-groups";
import { fetchAgents } from "@/lib/agents";
import {
  deleteChannel,
  fetchChannel,
  streamChannelMessage,
  updateChannel,
} from "@/lib/channels";
import type {
  Agent,
  AgentProfile,
  ChannelMessage,
  ChannelRecord,
  ChannelStreamEvent,
  ChatMessage,
  ToolPart,
  ToolTask,
} from "@/lib/types";
import { cn } from "@/lib/utils";

function profileFor(
  message: ChannelMessage,
  participants: AgentProfile[],
): AgentProfile {
  const found = message.agentId
    ? participants.find((agent) => agent.id === message.agentId)
    : undefined;
  if (found) return found;
  const name = message.agentName ?? "Former agent";
  return {
    id: message.agentId ?? name,
    name,
    role: "Former member",
    color: senderColor(name),
    shape: "star",
    seed: name,
  };
}

function recipientsFor(text: string, participants: AgentProfile[]) {
  const named = participants.filter((agent) =>
    new RegExp(
      `@${agent.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`,
      "i",
    ).test(text),
  );
  return named.length ? named : participants;
}

function withoutReasoning(message: ChannelMessage): ChatMessage {
  return {
    ...message,
    parts: undefined,
  };
}

export function ChannelView({ id }: { id: string }) {
  const router = useRouter();
  const [channel, setChannel] = useState<ChannelRecord | null>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [availableAgents, setAvailableAgents] = useState<Agent[]>([]);
  const [value, setValue] = useState<ComposerValue>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingNames, setPendingNames] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsName, setSettingsName] = useState("");
  const [settingsAgentIds, setSettingsAgentIds] = useState<string[]>([]);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const streamIds = useRef(new Map<string, string>());
  const loadedRef = useRef<string | null>(null);

  const participants = channel?.participants ?? [];
  const settingsAgents: AgentProfile[] = availableAgents.length
    ? availableAgents
    : participants;
  const participantLabel = participants.length
    ? participants.map((agent) => agent.name).join(", ")
    : "No agents yet";
  const hasText = getComposerText(value).trim().length > 0;

  useEffect(() => {
    if (loadedRef.current === id) return;
    loadedRef.current = id;
    let cancelled = false;
    abortRef.current?.abort();
    abortRef.current = null;
    setChannel(null);
    setMessages([]);
    setPendingNames([]);
    setBusy(false);
    setError("");
    setNotice("");
    setLoading(true);
    setMissing(false);
    fetchChannel(id)
      .then((data) => {
        if (cancelled) return;
        setChannel(data.channel);
        setMessages(data.channel.messages);
        setError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setMissing(true);
        setError(
          cause instanceof Error ? cause.message : "Could not load channel",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      abortRef.current?.abort();
      abortRef.current = null;
      if (loadedRef.current === id) loadedRef.current = null;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchAgents()
        .then((data) => {
          if (!cancelled) setAvailableAgents(data.agents);
        })
        .catch(() => undefined);
    };
    load();
    window.addEventListener(AGENTS_UPDATED, load);
    window.addEventListener(CHANNELS_UPDATED, load);
    return () => {
      cancelled = true;
      window.removeEventListener(AGENTS_UPDATED, load);
      window.removeEventListener(CHANNELS_UPDATED, load);
    };
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node || !stickRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, pendingNames]);

  useEffect(() => {
    if (busy) return;
    const reload = () => {
      fetchChannel(id)
        .then((data) => {
          setChannel(data.channel);
          setMessages(data.channel.messages);
        })
        .catch(() => undefined);
    };
    window.addEventListener(CHANNELS_UPDATED, reload);
    return () => window.removeEventListener(CHANNELS_UPDATED, reload);
  }, [busy, id]);

  function onScroll() {
    const node = scrollRef.current;
    if (!node) return;
    stickRef.current =
      node.scrollHeight - node.scrollTop - node.clientHeight < 140;
  }

  function replaceMessage(messageId: string, next: ChannelMessage) {
    setMessages((current) =>
      current.map((message) => (message.id === messageId ? next : message)),
    );
  }

  function patchStreamingMessage(
    agentId: string,
    updater: (message: ChannelMessage) => ChannelMessage,
  ) {
    const messageId = streamIds.current.get(agentId);
    if (!messageId) return;
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId ? updater(message) : message,
      ),
    );
  }

  function applyChannelEvent(event: ChannelStreamEvent) {
    if (event.type === "agent-start") {
      streamIds.current.set(event.agentId, event.messageId);
      setPendingNames((current) =>
        current.filter((name) => name !== event.agent.name),
      );
      setMessages((current) =>
        current.some((message) => message.id === event.messageId)
          ? current
          : [
              ...current,
              {
                id: event.messageId,
                role: "assistant",
                text: "",
                createdAt: new Date().toISOString(),
                parts: [{ type: "reasoning", text: "Reading the channel…" }],
                status: "streaming",
                agentId: event.agentId,
                agentName: event.agent.name,
              },
            ],
      );
      return;
    }
    if (event.type === "agent-event") {
      const inner = event.event;
      if (inner.type === "text-delta") {
        patchStreamingMessage(event.agentId, (message) => ({
          ...withoutReasoning(message),
          text: message.text + inner.delta,
          status: "streaming",
        }));
      } else if (inner.type === "reasoning-delta" && !inner.delta) {
        return;
      } else if (inner.type === "usage") {
        patchStreamingMessage(event.agentId, (message) => ({
          ...message,
          usage: inner.usage,
        }));
      } else if (inner.type === "notice") {
        setNotice(inner.message);
      } else if (inner.type === "error") {
        setError(inner.message);
      }
      return;
    }
    if (event.type === "done") {
      replaceMessage(event.message.id, event.message);
      setPendingNames((current) =>
        current.filter(
          (name) => name !== (event.message.agentName ?? ""),
        ),
      );
      return;
    }
    if (event.type === "error") {
      if (event.agentId) {
        const existing = streamIds.current.get(event.agentId);
        if (existing) {
          patchStreamingMessage(event.agentId, (message) => ({
            ...message,
            status: "error",
            error: event.message,
            parts: [{ type: "error", message: event.message }],
          }));
        } else {
          setMessages((current) => [
            ...current,
            {
              id: `error-${event.agentId}-${Date.now()}`,
              role: "assistant",
              text: "",
              createdAt: new Date().toISOString(),
              parts: [{ type: "error", message: event.message }],
              status: "error",
              error: event.message,
              agentId: event.agentId,
              agentName:
                participants.find((agent) => agent.id === event.agentId)
                  ?.name ?? "Agent",
            },
          ]);
        }
      } else {
        setError(event.message);
      }
      return;
    }
    if (event.type === "channel-done") {
      setBusy(false);
      setPendingNames([]);
      streamIds.current.clear();
      abortRef.current = null;
      announce(CHANNELS_UPDATED);
    }
  }

  async function sendText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const recipients = recipientsFor(trimmed, participants);
    const optimistic: ChannelMessage = {
      id: `local-${crypto.randomUUID()}`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
      status: "complete",
    };
    setMessages((current) => [...current, optimistic]);
    setValue([]);
    setError("");
    setNotice("");
    setBusy(true);
    setPendingNames(recipients.map((agent) => agent.name));
    streamIds.current.clear();
    stickRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamChannelMessage(
        id,
        { text: trimmed },
        { signal: controller.signal, onEvent: applyChannelEvent },
      );
    } catch (cause) {
      if ((cause as { name?: string }).name !== "AbortError") {
        setError(
          cause instanceof Error ? cause.message : "Could not send message",
        );
      }
    } finally {
      setBusy(false);
      setPendingNames([]);
      streamIds.current.clear();
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function submit(value: ComposerValue) {
    void sendText(getComposerText(value));
  }

  function addMention(name: string) {
    const existing = getComposerText(value).trim();
    setValue([
      {
        type: "text",
        text: existing ? `${existing} @${name} ` : `@${name} `,
      },
    ]);
  }

  function openSettings() {
    if (!channel) return;
    setSettingsName(channel.name);
    setSettingsAgentIds(channel.agentIds);
    setSettingsError("");
    setSettingsOpen(true);
  }

  async function saveSettings() {
    if (!channel || settingsBusy) return;
    const name = settingsName.trim();
    if (!name || !settingsAgentIds.length) {
      setSettingsError("A channel needs a name and at least one agent.");
      return;
    }
    setSettingsBusy(true);
    setSettingsError("");
    try {
      const data = await updateChannel(channel.id, {
        name,
        agentIds: settingsAgentIds,
      });
      setChannel(data.channel);
      setSettingsOpen(false);
      setNotice(
        data.channel.agentIds.length === 1
          ? "Channel updated. One agent is in the room."
          : `Channel updated. ${data.channel.agentIds.length} agents are in the room.`,
      );
      announce(CHANNELS_UPDATED);
    } catch (cause) {
      setSettingsError(
        cause instanceof Error ? cause.message : "Could not update channel",
      );
    } finally {
      setSettingsBusy(false);
    }
  }

  async function removeChannel() {
    if (!channel || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteChannel(channel.id);
      announce(CHANNELS_UPDATED);
      router.push("/app/agents");
    } catch (cause) {
      setSettingsError(
        cause instanceof Error ? cause.message : "Could not delete channel",
      );
      setDeleteOpen(false);
    } finally {
      setDeleteBusy(false);
    }
  }

  function decide(part: ToolPart, decision: "approved" | "rejected") {
    if (!channel) return;
    const owner = messages.find((message) =>
      message.parts?.some(
        (item) => item.type === "tool" && item.id === part.id,
      ),
    );
    if (!owner) return;
    void approveToolCall(
      `/api/channels/${channel.id}/messages`,
      owner.id,
      part.id,
      decision,
    )
      .then((data) => replaceMessage(data.message.id, data.message))
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error ? cause.message : "Could not update the action",
        ),
      );
  }

  function changeTasks(part: ToolPart, tasks: ToolTask[]) {
    if (!channel) return;
    const owner = messages.find((message) =>
      message.parts?.some(
        (item) => item.type === "tool" && item.id === part.id,
      ),
    );
    if (!owner) return;
    void updateTaskList(
      `/api/channels/${channel.id}/messages`,
      owner.id,
      part.id,
      tasks,
    )
      .then((data) => replaceMessage(data.message.id, data.message))
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error ? cause.message : "Could not update the tasks",
        ),
      );
  }

  if (loading) {
    return (
      <div className="agents-theme flex h-full items-center justify-center bg-background text-sm text-muted-foreground">
        Loading channel…
      </div>
    );
  }

  if (missing || !channel) {
    return (
      <div className="agents-theme flex h-full flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm font-medium">This channel could not be found.</p>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          {error || "It may have been removed, or the link is wrong."}
        </p>
        <Button render={<Link href="/app/agents" />} size="sm" variant="outline">
          Back to agents
        </Button>
      </div>
    );
  }

  return (
    <div className="agents-theme relative flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-3 py-2 sm:px-4">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
          <Hash aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-semibold leading-5">
            <span className="truncate">{channel.name}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-secondary px-1.5 py-px text-[9px] font-medium text-muted-foreground">
              <Users aria-hidden="true" className="size-2.5" />
              {participants.length}
            </span>
          </p>
          <p className="truncate text-[10.5px] text-muted-foreground">
            {participantLabel}
          </p>
        </div>
        <div className="hidden -space-x-1.5 sm:flex">
          {participants.slice(0, 4).map((agent) => (
            <AgentAvatar agent={agent} key={agent.id} size={24} />
          ))}
          {participants.length > 4 ? (
            <span className="grid size-6 place-items-center rounded-full bg-secondary text-[9px] font-medium text-muted-foreground">
              +{participants.length - 4}
            </span>
          ) : null}
        </div>
        <Button
          aria-label="Channel settings"
          className="text-muted-foreground hover:text-foreground"
          onClick={openSettings}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <Settings2 aria-hidden="true" />
        </Button>
        <Button
          aria-label="All agents"
          className="text-muted-foreground hover:text-foreground lg:hidden"
          render={<Link href="/app/agents" />}
          size="icon-sm"
          variant="ghost"
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          className="ag-scroll absolute inset-0 overflow-y-auto"
          onScroll={onScroll}
          ref={scrollRef}
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-6 pb-10 sm:px-6">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-4 pt-12 text-center">
                <div className="flex -space-x-2">
                  {participants.slice(0, 5).map((agent) => (
                    <AgentAvatar agent={agent} key={agent.id} size={40} />
                  ))}
                </div>
                <div>
                  <h2 className="font-serif text-xl font-semibold tracking-tight">
                    Welcome to #{channel.name}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                    {participants.length} agent
                    {participants.length === 1 ? "" : "s"} are in this room.
                    Ask everyone at once, or ping one with @name.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {participants.map((agent) => (
                    <button
                      className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-secondary"
                      key={agent.id}
                      onClick={() => addMention(agent.name)}
                      type="button"
                    >
                      @{agent.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, index) => (
                <AgentMessage
                  agent={
                    message.role === "assistant"
                      ? profileFor(message, participants)
                      : (participants[0] ?? {
                          id: "none",
                          name: "Channel",
                          role: "",
                          color: "#8B5CF6",
                          shape: "star",
                          seed: "channel",
                        })
                  }
                  isLast={index === messages.length - 1}
                  key={message.id}
                  message={message}
                  onDecide={message.role === "assistant" ? decide : undefined}
                  onTasksChange={
                    message.role === "assistant" ? changeTasks : undefined
                  }
                  onUiAction={(prompt) => void sendText(prompt)}
                  streaming={
                    message.role === "assistant" &&
                    message.status === "streaming"
                  }
                  uiBusy={busy}
                />
              ))
            )}

            {pendingNames.length ? (
              <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-3 py-2">
                <ThinkingState
                  dots
                  text={`${pendingNames.slice(0, 3).join(", ")}${
                    pendingNames.length > 3
                      ? ` +${pendingNames.length - 3}`
                      : ""
                  } ${pendingNames.length === 1 ? "is" : "are"} reading the channel`}
                />
              </div>
            ) : null}

            {notice ? (
              <p className="rounded-lg border border-info/24 bg-info/8 px-3 py-2 text-[12px] leading-relaxed text-foreground/80">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p
                className="flex items-start gap-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground"
                role="alert"
              >
                <span className="flex-1">{error}</span>
                <button
                  className="shrink-0 underline"
                  onClick={() => setError("")}
                  type="button"
                >
                  Dismiss
                </button>
              </p>
            ) : null}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-linear-to-t from-background via-background/70 to-transparent" />
      </div>

      <div className="relative z-20 shrink-0 px-4 pb-4 pt-1 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer
            ariaLabel={`Message ${channel.name}`}
            banner={
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-medium text-muted-foreground">
                  Ping
                </span>
                {participants.map((agent) => (
                  <button
                    className="rounded-full border border-border/70 bg-card px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    key={agent.id}
                    onClick={() => addMention(agent.name)}
                    type="button"
                  >
                    @{agent.name}
                  </button>
                ))}
                <span className="ms-auto text-[10.5px] text-muted-foreground/70">
                  No ping → everyone replies
                </span>
              </div>
            }
            busy={busy}
            canSend={hasText}
            footerNote={`Everyone in #${channel.name} sees this thread. Each agent replies in its own voice.`}
            inputDisabled={busy}
            onStop={() => abortRef.current?.abort()}
            onSubmit={submit}
            onValueChange={setValue}
            placeholder={
              busy
                ? "Agents are replying…"
                : `Message #${channel.name} — or @ping one agent…`
            }
            value={value}
          />
        </div>
      </div>

      <Dialog onOpenChange={setSettingsOpen} open={settingsOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Channel settings</DialogTitle>
            <DialogDescription>
              Rename the channel or change who is in it. Agents keep their own
              identity and memories.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <Input
              aria-label="Channel name"
              onChange={(event) => setSettingsName(event.target.value)}
              value={settingsName}
            />
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                Agents
                <span className="ms-1.5 font-normal text-muted-foreground/70">
                  {settingsAgentIds.length} selected
                </span>
              </p>
              <div className="ag-scroll flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                {settingsAgents.map((agent) => {
                  const checked = settingsAgentIds.includes(agent.id);
                  return (
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors",
                        checked
                          ? "border-info/40 bg-info/8"
                          : "border-border/60 bg-muted/20 hover:bg-muted/40",
                      )}
                      key={agent.id}
                    >
                      <input
                        checked={checked}
                        className="size-3.5 accent-[var(--accent)]"
                        onChange={() =>
                          setSettingsAgentIds((current) =>
                            current.includes(agent.id)
                              ? current.filter((id) => id !== agent.id)
                              : [...current, agent.id],
                          )
                        }
                        type="checkbox"
                      />
                      <AgentAvatar agent={agent} size={26} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium">
                          {agent.name}
                        </span>
                        <span className="block truncate text-[10.5px] text-muted-foreground">
                          {agent.role}
                        </span>
                      </span>
                      {checked ? (
                        <Check
                          aria-hidden="true"
                          className="size-3.5 text-info"
                        />
                      ) : null}
                    </label>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10.5px] text-muted-foreground/70">
                Select agents here, or drag them onto this channel in the
                sidebar.
              </p>
            </div>
            {settingsError ? (
              <p className="rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
                {settingsError}
              </p>
            ) : null}
          </DialogPanel>
          <DialogFooter className="justify-between">
            <Button
              onClick={() => setDeleteOpen(true)}
              type="button"
              variant="destructive"
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => setSettingsOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                disabled={
                  settingsBusy ||
                  !settingsName.trim() ||
                  !settingsAgentIds.length
                }
                onClick={() => void saveSettings()}
                type="button"
              >
                {settingsBusy ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <AlertDialog onOpenChange={setDeleteOpen} open={deleteOpen}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete #{channel.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the channel and its shared thread. The agents
              themselves are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Keep channel
            </AlertDialogClose>
            <Button
              disabled={deleteBusy}
              onClick={() => void removeChannel()}
              size="sm"
              type="button"
              variant="destructive"
            >
              {deleteBusy ? "Deleting…" : "Delete channel"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
