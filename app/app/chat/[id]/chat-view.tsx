"use client";

import {
  ArrowDown,
  Layers,
  Paperclip,
  Settings2,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ChatComposer } from "@/components/ai/chat-composer";
import { ContextMeter } from "@/components/ai/context-meter";
import { MessageView } from "@/components/ai/message-view";
import { ModelPicker } from "@/components/ai/model-picker";
import { ThinkingIndicator } from "@/components/ai/thinking";
import { VoiceDialog } from "@/components/ai/voice-dialog";
import { useDui } from "@/components/dui/use-dui";
import { Button } from "@/components/ui/button";
import {
  type ComposerValue,
  getComposerText,
} from "@/components/ui/composer";
import { Spinner } from "@/components/ui/spinner";
import { toastManager } from "@/components/ui/toast";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { SKILL_PACKS } from "@/lib/skills/packs";
import { contextStats } from "@/lib/ai/context";
import {
  approveToolCall,
  fetchProviders,
  streamChat,
  updateTaskList,
  type ChatRequestBody,
  type ProviderBundle,
} from "@/lib/ai-client";
import { apiRequest } from "@/lib/api";
import {
  announce,
  CHATS_UPDATED,
  NOTIFICATIONS_UPDATED,
} from "@/lib/app-events";
import {
  getLiveSnapshot,
  setLiveController,
  setLiveMessages,
  setLiveStatus,
  setLiveStreaming,
  stopLive,
  subscribeLive,
} from "@/lib/chat-live";
import { clearPendingChat, peekPendingChat } from "@/lib/chat-route";
import {
  selectionFrom,
  storeSelection,
  type ModelSelection,
} from "@/lib/model-selection";
import type {
  Attachment,
  ChatMessage,
  ChatRecord,
  ChatRisk,
  MessagePart,
  ProviderView,
  ToolPart,
  ToolTask,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { getActiveWorkspace } from "@/lib/workspace";

const MAX_ATTACHMENTS = 6;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const TEXT_ATTACHMENT_LIMIT = 120_000;
const PUBLISH_INTERVAL_MS = 80;
const STICK_THRESHOLD_PX = 140;
const TEXT_FILE_PATTERN =
  /\.(md|mdx|ts|tsx|js|jsx|json|css|html|py|rs|go|sql|yaml|yml|txt|csv)$/i;

const STARTER_PROMPTS = [
  {
    label: "Plan a feature",
    prompt:
      "Plan a small feature from brief to preview. If a timeline, checklist, or decision table makes it clearer, render one.",
  },
  {
    label: "Compare options",
    prompt:
      "Compare two options for a two-week prototype and recommend one. A compact table is fine if it helps.",
  },
  {
    label: "Review a diff",
    prompt:
      "Review a proposed change. Show the diff and call out risks and next actions.",
  },
  {
    label: "Explore the workspace",
    prompt:
      "What should I know about this workspace right now? Search memories first and keep it brief.",
  },
];

function isAbortError(cause: unknown) {
  // DOMException extends Error in browsers; some runtimes throw a plain Error.
  return cause instanceof Error && cause.name === "AbortError";
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function textOfParts(parts: MessagePart[]) {
  return parts
    .filter((part): part is Extract<MessagePart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

type StreamStart = { messageId: string; providerId: string; model: string };

export function ChatView() {
  const { id: slug } = useParams<{ id: string }>();
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [modelNames, setModelNames] = useState<Record<string, string>>({});
  const [contextLimits, setContextLimits] = useState<Record<string, number>>({});
  const [compacting, setCompacting] = useState(false);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [selection, setSelection] = useState<ModelSelection>({
    providerId: "",
    model: "",
    effort: "medium",
    toolsEnabled: true,
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [value, setValue] = useState<ComposerValue>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busyPartId, setBusyPartId] = useState<string | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [closed, setClosed] = useState<ClosedChat | null>(null);
  const [reopening, setReopening] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [dockHeight, setDockHeight] = useState(160);
  const [dragging, setDragging] = useState(false);
  /** Ephemeral agent swarm: throwaway specialists work the next message. */
  const [swarm, setSwarm] = useState(false);
  /** Minimal skill packs active in this chat (Office / Frontend / General). */
  const [skillPacks, setSkillPacks] = useState<string[]>(["general"]);
  const [packsOpen, setPacksOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const abortRef = useRef<{ slug: string; controller: AbortController } | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const streamingRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const closedRef = useRef<ClosedChat | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef<string | null>(null);
  const noticeKeys = useRef(new Set<string>());
  const localIdRef = useRef(0);
  const reloadTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  const hasText = getComposerText(value).trim().length > 0;
  const configuredProviders = providers.filter(
    (provider) => provider.configured || provider.available,
  );
  const lastUsage = [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && message.usage)?.usage;
  const context = contextStats({
    messages,
    model: selection.model,
    overrides: contextLimits,
    usage: lastUsage,
  });
  const lastMessage = messages[messages.length - 1];
  const showThinking =
    streaming &&
    !(lastMessage?.role === "assistant" && lastMessage.status === "streaming");
  const canSend =
    (hasText || attachments.length > 0) && !streaming && !closed && !missing;
  const canAttach =
    !loading &&
    !missing &&
    !streaming &&
    !closed &&
    attachments.length < MAX_ATTACHMENTS;

  const updateSelection = useCallback((patch: Partial<ModelSelection>) => {
    setSelection((current) => {
      const next = { ...current, ...patch };
      storeSelection(next);
      return next;
    });
  }, []);

  /**
   * Every apply* helper writes to the live store for *its* slug, but only
   * touches React state when that slug is still on screen. A stream that keeps
   * running in the background can then never paint into another chat.
   */
  const applyMessages = useCallback(
    (updater: ChatMessage[] | ((current: ChatMessage[]) => ChatMessage[])) => {
      const current = loadedRef.current === slug;
      const live = current ? null : getLiveSnapshot(slug);
      const base = current ? messagesRef.current : (live?.messages ?? []);
      const next = typeof updater === "function" ? updater(base) : updater;
      if (current) {
        messagesRef.current = next;
        setMessages(next);
      }
      setLiveMessages(slug, next, {
        streaming: current ? streamingRef.current : Boolean(live?.streaming),
        startedAt: current ? startedAtRef.current : (live?.startedAt ?? null),
      });
    },
    [slug],
  );

  const applyStreaming = useCallback(
    (next: boolean, startedAt: number | null = null) => {
      const current = loadedRef.current === slug;
      const at = next
        ? (startedAt ??
          (current
            ? startedAtRef.current
            : (getLiveSnapshot(slug)?.startedAt ?? null)))
        : null;
      if (current) {
        streamingRef.current = next;
        startedAtRef.current = at;
        setStreaming(next);
        setStartedAt(at);
      }
      setLiveStreaming(slug, next, { startedAt: at });
    },
    [slug],
  );

  const applyError = useCallback(
    (message: string) => {
      if (loadedRef.current === slug) setError(message);
      setLiveStatus(slug, { error: message });
    },
    [slug],
  );

  const applyNotice = useCallback(
    (message: string) => {
      if (loadedRef.current === slug) setNotice(message);
      setLiveStatus(slug, { notice: message });
    },
    [slug],
  );

  const applyClosed = useCallback(
    (next: ClosedChat | null) => {
      if (loadedRef.current !== slug) return;
      closedRef.current = next;
      setClosed(next);
    },
    [slug],
  );

  const reopen = useCallback(async () => {
    if (reopening) return;
    setReopening(true);
    try {
      await apiRequest(`/api/chats/${slug}`, {
        method: "PATCH",
        body: JSON.stringify({ closed: false }),
      });
      applyClosed(null);
      announce(CHATS_UPDATED);
      toastManager.add({
        title: "Chat reopened",
        description: "This thread accepts new messages again.",
        type: "success",
      });
    } catch (cause) {
      applyError(
        cause instanceof Error ? cause.message : "Could not reopen this chat.",
      );
    } finally {
      setReopening(false);
    }
  }, [applyClosed, applyError, reopening, slug]);

  const closedNotice = useCallback(() => {
    toastManager.add({
      title: "Chat closed",
      description: "Reopen this chat to keep chatting.",
      type: "info",
    });
  }, []);

  const reloadChat = useCallback(async () => {
    if (loadedRef.current !== slug) return;
    try {
      const data = await apiRequest<{ chat: ChatRecord }>(`/api/chats/${slug}`);
      if (loadedRef.current !== slug) return;
      applyMessages(data.chat.messages);
      applyClosed(closedFromRecord(data.chat));
      setMissing(false);
    } catch {
      // The error banner already explains the failure.
    }
  }, [slug, applyMessages, applyClosed]);

  const scheduleReload = useCallback(
    (delay: number) => {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        reloadTimerRef.current = null;
        void reloadChat();
      }, delay);
    },
    [reloadChat],
  );

  const compactContext = useCallback(async () => {
    if (compacting || streamingRef.current) return;
    setCompacting(true);
    try {
      await apiRequest(`/api/chats/${slug}/compact`, {
        method: "POST",
        body: JSON.stringify({
          providerId: selection.providerId,
          model: selection.model,
        }),
      });
      announce(CHATS_UPDATED);
      toastManager.add({
        title: "Context compacted",
        description: "Older turns were summarized and kept as context.",
        type: "success",
      });
      await reloadChat();
    } catch (cause) {
      toastManager.add({
        title: "Could not compact context",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setCompacting(false);
    }
  }, [compacting, reloadChat, selection.model, selection.providerId, slug]);

  /**
   * The stream accumulates into a private draft; publishing snapshots the
   * draft (message + one level of parts) so React state and the live store
   * never share objects the stream is still mutating.
   */
  const publish = useCallback(
    (assistant: ChatMessage) => {
      const snapshot: ChatMessage = {
        ...assistant,
        parts: assistant.parts?.map((part) => ({ ...part })),
      };
      if (snapshot.parts?.length) snapshot.text = textOfParts(snapshot.parts);
      applyMessages((current) => {
        const index = current.findIndex((message) => message.id === snapshot.id);
        if (index < 0) return [...current, snapshot];
        return current.map((message, itemIndex) =>
          itemIndex === index ? snapshot : message,
        );
      });
    },
    [applyMessages],
  );

  /**
   * Token deltas arrive faster than the screen can usefully repaint. Coalesce
   * them so long threads stay responsive; tool/error/done events flush now.
   */
  const pendingRef = useRef<ChatMessage | null>(null);
  const timerRef = useRef<number | null>(null);

  const cancelPublish = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingRef.current = null;
  }, []);

  const flushPublish = useCallback(() => {
    const next = pendingRef.current;
    pendingRef.current = null;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (next) publish(next);
  }, [publish]);

  const schedulePublish = useCallback(
    (assistant: ChatMessage) => {
      pendingRef.current = assistant;
      if (timerRef.current !== null) return;
      timerRef.current = window.setTimeout(flushPublish, PUBLISH_INTERVAL_MS);
    },
    [flushPublish],
  );

  useEffect(() => cancelPublish, [cancelPublish]);

  const runStream = useCallback(
    async (options: {
      body: ChatRequestBody;
      optimistic?: { message: ChatMessage; replaceFromIndex?: number };
    }) => {
      const current = loadedRef.current === slug;
      const busy = current
        ? streamingRef.current
        : Boolean(getLiveSnapshot(slug)?.streaming);
      if (busy) return;
      const startedAt = Date.now();
      applyStreaming(true, startedAt);
      applyError("");
      applyNotice("");
      noticeKeys.current.clear();
      const controller = new AbortController();
      if (current) abortRef.current = { slug, controller };
      setLiveController(slug, controller);

      if (options.optimistic) {
        const optimistic = options.optimistic;
        applyMessages((messagesNow) => {
          if (typeof optimistic.replaceFromIndex === "number") {
            return [
              ...messagesNow.slice(0, optimistic.replaceFromIndex),
              optimistic.message,
            ];
          }
          return [...messagesNow, optimistic.message];
        });
      }

      let assistant: ChatMessage | null = null;
      const ensureAssistant = (event: StreamStart) => {
        if (assistant) return assistant;
        assistant = {
          id: event.messageId,
          role: "assistant",
          text: "",
          createdAt: new Date().toISOString(),
          parts: [],
          providerId: event.providerId,
          model: event.model,
          status: "streaming",
        };
        publish(assistant);
        return assistant;
      };

      try {
        const { message: finalMessage, error: streamError } = await streamChat(
          `/api/chats/${slug}/messages`,
          options.body,
          {
            signal: controller.signal,
            onEvent: (event) => {
              if (event.type === "start") {
                ensureAssistant(event);
                return;
              }
              if (event.type === "chat-closed") {
                if (event.closed) {
                  applyClosed({
                    reason: event.reason,
                    confidence: event.confidence,
                    risk: event.risk,
                    at: new Date().toISOString(),
                    by: "ai",
                  });
                  toastManager.add({
                    title: "Chat closed",
                    description: `${event.reason} (${Math.round(
                      event.confidence * 100,
                    )}% confidence)`,
                    type: "warning",
                  });
                  announce(CHATS_UPDATED);
                }
                return;
              }
              if (event.type === "notice") {
                if (noticeKeys.current.has(event.message)) return;
                noticeKeys.current.add(event.message);
                applyNotice(event.message);
                return;
              }
              if (!assistant) {
                if (event.type === "error") applyError(event.message);
                return;
              }
              const draft = assistant;
              if (event.type === "reasoning-delta") {
                const parts = draft.parts ?? [];
                const last = parts[parts.length - 1];
                if (last?.type === "reasoning") {
                  last.text += event.delta;
                } else {
                  parts.push({ type: "reasoning", text: event.delta, durationMs: 0 });
                }
                draft.parts = parts;
                schedulePublish(draft);
                return;
              }
              if (event.type === "text-delta") {
                const parts = draft.parts ?? [];
                const last = parts[parts.length - 1];
                if (last?.type === "text") {
                  last.text += event.delta;
                } else {
                  parts.push({ type: "text", text: event.delta });
                }
                draft.parts = parts;
                schedulePublish(draft);
                return;
              }
              if (event.type === "tool-start" || event.type === "tool-result") {
                const parts = draft.parts ?? [];
                const index = parts.findIndex(
                  (part) => part.type === "tool" && part.id === event.tool.id,
                );
                if (index >= 0) parts[index] = event.tool;
                else parts.push(event.tool);
                draft.parts = parts;
                cancelPublish();
                publish(draft);
                return;
              }
              if (event.type === "usage") {
                draft.usage = event.usage;
                cancelPublish();
                publish(draft);
                return;
              }
              if (event.type === "error") {
                applyError(event.message);
                const parts = draft.parts ?? [];
                if (
                  !parts.some(
                    (part) =>
                      part.type === "error" && part.message === event.message,
                  )
                ) {
                  parts.push({ type: "error", message: event.message });
                }
                draft.parts = parts;
                draft.status = "error";
                draft.error = event.message;
                cancelPublish();
                publish(draft);
                return;
              }
              if (event.type === "done") {
                cancelPublish();
                assistant = event.message;
                applyMessages((messagesNow) =>
                  messagesNow.some((item) => item.id === event.message.id)
                    ? messagesNow.map((item) =>
                        item.id === event.message.id ? event.message : item,
                      )
                    : [...messagesNow, event.message],
                );
                return;
              }
            },
          },
        );

        if (finalMessage) {
          applyMessages((messagesNow) =>
            messagesNow.some((item) => item.id === finalMessage.id)
              ? messagesNow.map((item) =>
                  item.id === finalMessage.id ? finalMessage : item,
                )
              : [...messagesNow, finalMessage],
          );
        }
        if (streamError) applyError(streamError);
        announce(CHATS_UPDATED);
      } catch (cause) {
        // Assignments happen inside the event callback, which flow analysis
        // cannot see; the declared type is still ChatMessage | null.
        const pendingAssistant = assistant as unknown as ChatMessage | null;
        cancelPublish();
        if (isAbortError(cause)) {
          if (pendingAssistant) {
            pendingAssistant.status = "stopped";
            publish(pendingAssistant);
          }
          scheduleReload(450);
          return;
        }
        const message =
          cause instanceof Error ? cause.message : "Could not send that message.";
        applyError(message);
        if (pendingAssistant) {
          pendingAssistant.status = "error";
          pendingAssistant.error = message;
          pendingAssistant.parts = [
            ...(pendingAssistant.parts ?? []),
            { type: "error", message },
          ];
          publish(pendingAssistant);
        }
        scheduleReload(650);
      } finally {
        cancelPublish();
        applyStreaming(false);
        if (abortRef.current?.controller === controller) abortRef.current = null;
        setLiveController(slug, null);
      }
    },
    [
      applyClosed,
      applyError,
      applyMessages,
      applyNotice,
      applyStreaming,
      cancelPublish,
      publish,
      schedulePublish,
      scheduleReload,
      slug,
    ],
  );

  useEffect(() => {
    if (loadedRef.current === slug) return;
    loadedRef.current = slug;
    noticeKeys.current.clear();
    const live = getLiveSnapshot(slug);
    const hasLive = Boolean(live && (live.streaming || live.messages.length));
    setLoading(!hasLive);
    setMissing(false);
    setError("");
    setNotice("");
    setEditing(null);
    setValue([]);
    setAttachments([]);
    applyClosed(null);
    stickRef.current = true;
    setPinned(true);
    if (live && hasLive) {
      messagesRef.current = live.messages;
      // Seeding from the live store avoids a flash before the fetch resolves.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessages(live.messages);
      streamingRef.current = live.streaming;
      setStreaming(live.streaming);
      startedAtRef.current = live.startedAt ?? null;
      setStartedAt(live.startedAt ?? null);
      if (live.error) setError(live.error);
      if (live.notice) setNotice(live.notice);
    } else {
      messagesRef.current = [];
      setMessages([]);
      streamingRef.current = false;
      setStreaming(false);
      startedAtRef.current = null;
      setStartedAt(null);
    }

    const stale = () => loadedRef.current !== slug;

    async function load() {
      try {
        const bundle: ProviderBundle = await fetchProviders();
        if (stale()) return;
        setProviders(bundle.providers);
        setModelNames(bundle.app.modelNames ?? {});
        setContextLimits(bundle.app.contextLimits ?? {});
        setProvidersLoading(false);

        const base = selectionFrom(bundle.providers, bundle.app);
        const selectionFor = (list: ChatMessage[]): ModelSelection => {
          const lastAssistant = [...list]
            .reverse()
            .find((message) => message.role === "assistant" && message.providerId);
          return lastAssistant
            ? {
                providerId: lastAssistant.providerId ?? base.providerId,
                model: lastAssistant.model ?? base.model,
                effort: base.effort,
                toolsEnabled: base.toolsEnabled,
              }
            : base;
        };

        if (hasLive) {
          const nextSelection = selectionFor(live?.messages ?? []);
          setSelection(nextSelection);
          storeSelection(nextSelection);
          setLoading(false);
          // The live store holds messages only, so read the lock state quietly.
          void apiRequest<{ chat: ChatRecord }>(`/api/chats/${slug}`)
            .then((data) => {
              if (!stale()) applyClosed(closedFromRecord(data.chat));
            })
            .catch(() => {
              // Keep the stream going; the lock state is cosmetic here.
            });
          return;
        }

        const pending = peekPendingChat(slug);
        if (pending) {
          const optimistic: ChatMessage = {
            id: `pending-${slug}`,
            role: "user",
            text: pending.text,
            createdAt: new Date(pending.createdAt).toISOString(),
            status: "complete",
          };
          applyMessages([optimistic]);
          const created = await apiRequest<{ chat: ChatRecord }>("/api/chats", {
            method: "POST",
            body: JSON.stringify({
              slug,
              title: pending.text,
              firstMessage: pending.text,
              createdAt: pending.createdAt,
              workspace: getActiveWorkspace(),
            }),
          });
          clearPendingChat(slug);
          applyMessages(created.chat.messages);
          announce(CHATS_UPDATED);
          announce(NOTIFICATIONS_UPDATED);
          const nextSelection: ModelSelection = {
            providerId: pending.providerId || base.providerId,
            model: pending.model || base.model,
            effort: pending.effort ?? base.effort,
            toolsEnabled: true,
          };
          if (!stale()) {
            setSelection(nextSelection);
            storeSelection(nextSelection);
            setLoading(false);
            setSwarm(pending.swarm === true);
          }
          // The kickoff still runs when stale: the live store keeps the new
          // thread warm while the user is already looking at another chat.
          void runStream({
            body: {
              ...nextSelection,
              regenerate: true,
              swarm: pending.swarm === true,
              skillPacks: ["general"],
            },
          });
          return;
        }

        const data = await apiRequest<{ chat: ChatRecord }>(`/api/chats/${slug}`);
        if (stale()) return;
        applyMessages(data.chat.messages);
        setSkillPacks(data.chat.skillPacks?.length ? data.chat.skillPacks : ["general"]);
        applyClosed(closedFromRecord(data.chat));
        const nextSelection = selectionFor(data.chat.messages);
        setSelection(nextSelection);
        storeSelection(nextSelection);
        setLoading(false);
      } catch (cause) {
        if (stale()) return;
        const message =
          cause instanceof Error ? cause.message : "Could not load this chat";
        applyError(message);
        if (message.toLowerCase().includes("not found")) setMissing(true);
        setLoading(false);
        setProvidersLoading(false);
      }
    }

    void load();
    return () => {
      // Deliberately leave the stream running. The live store keeps the thread
      // and the thinking state warm while the user is on another page. Only
      // the reconciliation timer is tidied so it cannot fire into a new chat.
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, [slug, applyClosed, applyError, applyMessages, runStream]);

  useEffect(() => {
    const unsubscribe = subscribeLive(slug, () => {
      const snapshot = getLiveSnapshot(slug);
      if (!snapshot) return;
      // `applyMessages` writes the same array into the live store; skip the
      // echo so a streaming delta never renders the thread twice.
      if (snapshot.messages !== messagesRef.current) {
        messagesRef.current = snapshot.messages;
        setMessages(snapshot.messages);
      }
      streamingRef.current = snapshot.streaming;
      setStreaming(snapshot.streaming);
      startedAtRef.current = snapshot.startedAt ?? null;
      setStartedAt(snapshot.startedAt ?? null);
      if (snapshot.error) setError(snapshot.error);
      if (snapshot.notice) setNotice(snapshot.notice);
    });
    return unsubscribe;
  }, [slug]);

  // Keep the thread's bottom padding in sync with the dock, which grows when
  // the closed/editing/attachment/error banners appear.
  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const measure = () => setDockHeight(dock.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!stickRef.current) return;
    // Wait for layout so `scrollHeight` accounts for the newest row.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        const scroller = scrollRef.current;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [messages, streaming, dockHeight]);

  function onScroll() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const atBottom =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <
      STICK_THRESHOLD_PX;
    stickRef.current = atBottom;
    setPinned(atBottom);
  }

  const jumpToLatest = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    stickRef.current = true;
    setPinned(true);
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  function toggleSkillPack(packId: string) {
    setSkillPacks((current) => {
      const next = current.includes(packId)
        ? current.filter((pack) => pack !== packId)
        : [...current, packId];
      void apiRequest(`/api/chats/${slug}`, {
        method: "PATCH",
        body: JSON.stringify({ skillPacks: next }),
      }).catch(() => undefined);
      return next;
    });
  }

  async function readFiles(files: FileList | null) {
    if (!files?.length) return;
    if (closedRef.current) {
      closedNotice();
      return;
    }
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      toastManager.add({
        title: "Attachment limit reached",
        description: `Up to ${MAX_ATTACHMENTS} files per message.`,
        type: "info",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const next: Attachment[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toastManager.add({
          title: "File is too large",
          description: `${file.name} is over 2 MB.`,
          type: "error",
        });
        continue;
      }
      if (file.type.startsWith("image/") || file.type.startsWith("audio/")) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        }).catch(() => "");
        if (!dataUrl) continue;
        const isAudio = file.type.startsWith("audio/");
        next.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || (isAudio ? "audio/webm" : "image/png"),
          size: file.size,
          kind: isAudio ? "audio" : "image",
          dataUrl,
        });
        continue;
      }
      if (file.type.startsWith("text/") || TEXT_FILE_PATTERN.test(file.name)) {
        const text = await file.text().catch(() => "");
        if (!text.trim()) continue;
        next.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || "text/plain",
          size: file.size,
          kind: "text",
          text: text.slice(0, TEXT_ATTACHMENT_LIMIT),
        });
        continue;
      }
      toastManager.add({
        title: "Unsupported file",
        description: "Attach images, audio, or text-based files.",
        type: "error",
      });
    }
    // Clamp again: reads are async and the tray may have changed meanwhile.
    if (next.length) {
      setAttachments((current) => [...current, ...next].slice(0, MAX_ATTACHMENTS));
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSubmit(draft: ComposerValue) {
    if (streamingRef.current) return;
    if (closedRef.current) {
      closedNotice();
      return;
    }
    const text = getComposerText(draft).trim();
    if (!text && !attachments.length) return;
    const currentSelection = selection;
    if (!currentSelection.providerId || !currentSelection.model) {
      applyError(
        "Choose a model first. Open the model picker below, or connect a provider in Settings.",
      );
      return;
    }
    const sentAttachments = attachments;
    setAttachments([]);
    setValue([]);
    applyError("");

    if (editing) {
      const optimistic: ChatMessage = {
        id: editing.id,
        role: "user",
        text: text || sentAttachments.map((item) => item.name).join(", "),
        createdAt: new Date().toISOString(),
        attachments: sentAttachments.length ? sentAttachments : undefined,
        status: "complete",
      };
      const index = messagesRef.current.findIndex(
        (message) => message.id === editing.id,
      );
      setEditing(null);
      void runStream({
        body: {
          ...currentSelection,
          text,
          attachments: sentAttachments,
          editMessageId: editing.id,
          swarm,
          skillPacks,
        },
        optimistic: {
          message: optimistic,
          replaceFromIndex: index >= 0 ? index : undefined,
        },
      });
      return;
    }

    localIdRef.current += 1;
    const optimistic: ChatMessage = {
      id: `local-${localIdRef.current}`,
      role: "user",
      text: text || sentAttachments.map((item) => item.name).join(", "),
      createdAt: new Date().toISOString(),
      attachments: sentAttachments.length ? sentAttachments : undefined,
      status: "complete",
    };
    void runStream({
      body: {
        ...currentSelection,
        text,
        attachments: sentAttachments,
        swarm,
        skillPacks,
      },
      optimistic: { message: optimistic },
    });
  }

  const sendPrompt = useCallback(
    (prompt: string) => {
      if (streamingRef.current) return;
      if (closedRef.current) {
        closedNotice();
        return;
      }
      const text = prompt.trim();
      if (!text) return;
      const currentSelection = selection;
      if (!currentSelection.providerId || !currentSelection.model) {
        applyError("Choose a model first.");
        return;
      }
      setEditing(null);
      applyError("");
      localIdRef.current += 1;
      const optimistic: ChatMessage = {
        id: `local-${localIdRef.current}`,
        role: "user",
        text,
        createdAt: new Date().toISOString(),
        status: "complete",
      };
      void runStream({
        body: { ...currentSelection, text, swarm, skillPacks },
        optimistic: { message: optimistic },
      });
    },
    [applyError, closedNotice, runStream, selection, skillPacks, swarm],
  );

  const regenerate = useCallback(() => {
    if (streamingRef.current) return;
    if (closedRef.current) {
      closedNotice();
      return;
    }
    const list = messagesRef.current;
    const last = list[list.length - 1];
    if (!last) return;
    if (last.role === "assistant") {
      // Drop the stale answer, then ask again.
      applyMessages(list.slice(0, -1));
    } else if (last.role !== "user") {
      return;
    }
    // A trailing user message means the reply failed; retry it in place.
    void runStream({
      body: { ...selection, regenerate: true, swarm, skillPacks },
    });
  }, [applyMessages, closedNotice, runStream, selection, skillPacks, swarm]);

  const startEdit = useCallback(
    (message: ChatMessage) => {
      if (streamingRef.current) return;
      if (closedRef.current) {
        closedNotice();
        return;
      }
      setEditing({ id: message.id, text: message.text });
      setValue([{ type: "text", text: message.text }]);
      setAttachments(message.attachments ?? []);
      applyError("");
    },
    [applyError, closedNotice],
  );

  const decide = useCallback(
    async (part: ToolPart, decision: "approved" | "rejected") => {
      const owner = messagesRef.current.find((message) =>
        message.parts?.some((item) => item.type === "tool" && item.id === part.id),
      );
      if (!owner) return;
      setBusyPartId(part.id);
      try {
        const data = await approveToolCall(
          `/api/chats/${slug}/messages`,
          owner.id,
          part.id,
          decision,
        );
        applyMessages((current) =>
          current.map((message) =>
            message.id === data.message.id ? data.message : message,
          ),
        );
        toastManager.add({
          title: decision === "approved" ? "Approved" : "Rejected",
          description:
            decision === "approved"
              ? "The change was recorded in this workspace."
              : "Nothing was saved.",
          type: decision === "approved" ? "success" : "info",
        });
      } catch (cause) {
        applyError(
          cause instanceof Error ? cause.message : "Could not record approval.",
        );
      } finally {
        setBusyPartId(null);
      }
    },
    [applyError, applyMessages, slug],
  );

  const changeTasks = useCallback(
    async (part: ToolPart, tasks: ToolTask[]) => {
      const owner = messagesRef.current.find((message) =>
        message.parts?.some((item) => item.type === "tool" && item.id === part.id),
      );
      if (!owner) return;
      setBusyPartId(part.id);
      try {
        const data = await updateTaskList(
          `/api/chats/${slug}/messages`,
          owner.id,
          part.id,
          tasks,
        );
        applyMessages((current) =>
          current.map((message) =>
            message.id === data.message.id ? data.message : message,
          ),
        );
      } catch (cause) {
        applyError(
          cause instanceof Error ? cause.message : "Could not save the task list.",
        );
      } finally {
        setBusyPartId(null);
      }
    },
    [applyError, applyMessages, slug],
  );

  function stop() {
    if (abortRef.current?.slug === slug) abortRef.current.controller.abort();
    stopLive(slug);
    applyStreaming(false);
  }

  const dui = useDui(messages);

  return (
    <div
      className="relative h-full min-h-0 overflow-hidden bg-background text-foreground"
      onDragEnter={(event) => {
        if (!canAttach || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepthRef.current += 1;
        setDragging(true);
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragging(false);
      }}
      onDragOver={(event) => {
        if (!canAttach || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        dragDepthRef.current = 0;
        setDragging(false);
        if (!canAttach || !event.dataTransfer.files.length) return;
        event.preventDefault();
        void readFiles(event.dataTransfer.files);
      }}
    >
      <div
        aria-label="Conversation"
        className="absolute inset-0 overflow-y-auto"
        onScroll={onScroll}
        ref={scrollRef}
        role="region"
      >
        <div
          className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 pt-6 sm:gap-6"
          style={{ paddingBottom: dockHeight + 24 }}
        >
          {loading ? (
            <div className="flex flex-col gap-4 pt-12">
              <ThinkingIndicator label="Opening thread" />
              <div className="h-5 w-36 animate-pulse rounded bg-muted" />
              <div className="h-20 animate-pulse rounded-xl bg-muted/60" />
              <div className="h-5 w-52 animate-pulse rounded bg-muted" />
            </div>
          ) : missing ? (
            <div className="flex flex-col items-center gap-3 pt-16 text-center">
              <p className="text-sm font-medium">This chat could not be found.</p>
              <p className="max-w-sm text-[13px] text-muted-foreground">
                {error || "It may have been deleted, or the link is incorrect."}
              </p>
              <Button render={<Link href="/app" />} size="sm" variant="outline">
                Start a new chat
              </Button>
            </div>
          ) : messages.length === 0 ? (
            configuredProviders.length === 0 && !providersLoading ? (
              <div className="flex flex-col items-center gap-4 pt-12 text-center">
                <h2 className="font-heading text-2xl font-semibold tracking-tight">
                  Connect a model to start
                </h2>
                <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground">
                  Koda works with any OpenAI-compatible API. Add an API key, or
                  point it at Ollama or llama.cpp on this machine.
                </p>
                <Button render={<Link href="/app/settings" />} size="sm">
                  <Settings2 aria-hidden="true" />
                  Open provider settings
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-6 pt-12 text-center sm:pt-16">
                <div className="flex flex-col gap-1.5">
                  <h2 className="font-heading text-xl font-semibold tracking-tight sm:text-2xl">
                    What can I help with?
                  </h2>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    Ask a question, plan something, or paste a diff.
                  </p>
                </div>
                <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((suggestion) => (
                    <Button
                      className="rounded-full"
                      key={suggestion.label}
                      onClick={() => sendPrompt(suggestion.prompt)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {suggestion.label}
                    </Button>
                  ))}
                </div>
              </div>
            )
          ) : (
            messages.map((message, index) => (
              <MessageView
                busyPartId={busyPartId}
                duiDefinitions={dui.definitions}
                duiSurfaces={dui.surfaces}
                isLast={index === messages.length - 1}
                key={message.id}
                message={message}
                onDecide={decide}
                onEdit={message.role === "user" ? startEdit : undefined}
                onRegenerate={
                  message.role === "assistant" && index === messages.length - 1
                    ? regenerate
                    : undefined
                }
                onTasksChange={changeTasks}
                onUiAction={sendPrompt}
                streaming={
                  streaming &&
                  message.role === "assistant" &&
                  index === messages.length - 1
                }
                uiBusy={streaming}
              />
            ))
          )}

          {showThinking ? (
            <ThinkingIndicator
              label="Thinking"
              startedAt={startedAt ?? undefined}
            />
          ) : null}

          {notice ? (
            <p
              className="flex items-start gap-2 rounded-lg border border-info/24 bg-info/8 px-3 py-2 text-[12px] leading-relaxed text-info-foreground"
              role="status"
            >
              <span className="flex-1">{notice}</span>
              <Button
                aria-label="Dismiss notice"
                className="shrink-0"
                onClick={() => applyNotice("")}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </p>
          ) : null}
        </div>
      </div>

      {!pinned && messages.length > 0 ? (
        <div
          className="pointer-events-none absolute inset-x-0 z-50  flex justify-center"
          style={{ bottom: dockHeight + 12 }}
        >
          <Button
            className="pointer-events-auto rounded-full bg-secondary/75 px-3 py-1.5 backdrop-blur transition-colors hover:bg-card/100"
            onClick={jumpToLatest}
            size="sm"
            variant="secondary"
            type="button"
          >
            <ArrowDown aria-hidden="true" />
            Jump to latest
          </Button>
        </div>
      ) : null}

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-background from-80% to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-10"
        ref={dockRef}
      >
        <div className="pointer-events-auto mx-auto w-full max-w-4xl">
          {closed ? (
            <div
              className="mb-2 flex flex-col gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 sm:flex-row sm:items-start"
              role="status"
            >
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-warning"
              />
              <div className="min-w-0 flex-1 text-[12px] leading-relaxed text-warning-foreground">
                <p className="font-medium">
                  {closed.by === "user"
                    ? "You closed this chat"
                    : "Koda closed this chat"}
                </p>
                <p className="text-warning-foreground/80">{closed.reason}</p>
                {closed.by !== "user" ? (
                  <p className="mt-0.5 text-[11px] text-warning-foreground/60">
                    {Math.round(closed.confidence * 100)}% confidence
                    {closed.risk ? ` · ${closed.risk.replace("-", " ")}` : ""}
                  </p>
                ) : null}
              </div>
              <Button
                className="shrink-0 self-start"
                disabled={reopening}
                onClick={() => void reopen()}
                size="sm"
                type="button"
                variant="outline"
              >
                {reopening ? <Spinner className="size-3.5" /> : null}
                Reopen
              </Button>
            </div>
          ) : null}

          {editing ? (
            <div
              className="mb-2 flex items-center gap-2 rounded-lg border border-info/24 bg-info/8 px-3 py-1.5 text-[11px] text-info-foreground"
              role="status"
            >
              <span className="flex-1">
                Editing your message. Sending will replace the rest of the thread.
              </span>
              <Button
                aria-label="Cancel edit"
                onClick={() => {
                  setEditing(null);
                  setValue([]);
                  setAttachments([]);
                }}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : null}

          <ChatComposer
            className="w-full"
            allowEmpty={attachments.length > 0}
            ariaLabel="Message"
            attachments={attachments}
            banner={
              editing ? (
                <div
                  className="mb-2 flex items-center gap-2 rounded-lg border border-info/24 bg-info/8 px-3 py-1.5 text-[11px] text-info-foreground"
                  role="status"
                >
                  <span className="flex-1">
                    Editing your message. Sending will replace the rest of the
                    thread.
                  </span>
                  <Button
                    aria-label="Cancel edit"
                    onClick={() => {
                      setEditing(null);
                      setValue([]);
                      setAttachments([]);
                    }}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
              ) : undefined
            }
            afterPicker={
              <>
                <Popover onOpenChange={setPacksOpen} open={packsOpen}>
                  <PopoverTrigger
                    render={
                      <Button
                        aria-label="Chat skills"
                        className={cn(
                          "relative text-muted-foreground transition-colors duration-150 hover:text-foreground",
                          skillPacks.length && "text-foreground",
                        )}
                        disabled={loading || missing || providersLoading}
                        size="icon"
                        type="button"
                        variant="ghost"
                      />
                    }
                  >
                    <Layers aria-hidden="true" />
                    {skillPacks.length ? (
                      <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent" />
                    ) : null}
                  </PopoverTrigger>
                  <PopoverPopup align="end" className="w-72 p-2">
                    <p className="px-1.5 pb-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
                      Chat skills
                    </p>
                    {SKILL_PACKS.map((pack) => (
                      <label
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/40"
                        key={pack.id}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-0.5 text-[15px] leading-none"
                        >
                          {pack.emoji}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 text-[12.5px] font-medium text-foreground">
                            {pack.name}
                            <span className="font-mono text-[9px] text-muted-foreground/60">
                              {pack.skills.length} skill
                              {pack.skills.length === 1 ? "" : "s"}
                            </span>
                          </span>
                          <span className="block text-[11px] leading-relaxed text-muted-foreground">
                            {pack.description}
                          </span>
                        </span>
                        <Switch
                          aria-label={`${pack.name} skills`}
                          checked={skillPacks.includes(pack.id)}
                          onCheckedChange={() => toggleSkillPack(pack.id)}
                        />
                      </label>
                    ))}
                    <p className="px-1.5 pt-1.5 text-[10.5px] leading-relaxed text-muted-foreground/70">
                      Chats keep skills minimal. Agents carry the full set.
                    </p>
                  </PopoverPopup>
                </Popover>
                <Button
                  aria-label="Toggle agent swarm"
                  aria-pressed={swarm}
                  className={cn(
                    "text-muted-foreground transition-colors duration-150 hover:text-foreground",
                    swarm && "bg-accent/60 text-accent-foreground",
                  )}
                  disabled={loading || missing || streaming || Boolean(closed)}
                  onClick={() => setSwarm((current) => !current)}
                  size="icon"
                  title="Agent swarm — ephemeral specialists work together on your next message"
                  type="button"
                  variant="ghost"
                >
                  <Users aria-hidden="true" />
                </Button>
              </>
            }
            busy={streaming}
            canSend={canSend}
            contextMeter={
              <ContextMeter
                compacting={compacting}
                messages={messages}
                onCompact={
                  messages.length > 2 && !streaming
                    ? () => void compactContext()
                    : undefined
                }
                stats={context}
              />
            }
            disabled={Boolean(closed) || missing}
            dragging={dragging}
            error={
              error ? (
                <p
                  className="mb-2 flex items-start gap-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground"
                  role="alert"
                >
                  <span className="flex-1">{error}</span>
                  <Button
                    className="shrink-0 underline"
                    onClick={() => applyError("")}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Dismiss
                  </Button>
                </p>
              ) : undefined
            }
            footerNote="Koda is an AI and can make mistakes. Check important information and use your own judgment."
            modelPicker={
              <ModelPicker
                disabled={loading || missing || providersLoading}
                effort={selection.effort}
                model={selection.model}
                modelNames={modelNames}
                onEffortChange={(effort) => updateSelection({ effort })}
                onModelChange={(model) => updateSelection({ model })}
                onProviderChange={(providerId) => {
                  const provider = providers.find((item) => item.id === providerId);
                  updateSelection({
                    providerId,
                    model: provider?.defaultModel || provider?.models[0] || "",
                  });
                }}
                onProvidersChanged={(next) => {
                  setProviders(next);
                  const active = next.find((item) => item.id === selection.providerId);
                  if (active && !active.models.includes(selection.model)) {
                    updateSelection({
                      model: active.defaultModel || active.models[0] || "",
                    });
                  }
                }}
                providerId={selection.providerId}
                providers={providers}
              />
            }
            onAttach={() => fileInputRef.current?.click()}
            attachDisabled={!canAttach}
            onRemoveAttachment={(attachmentId) =>
              setAttachments((current) =>
                current.filter((item) => item.id !== attachmentId),
              )
            }
            onStop={stop}
            onSubmit={handleSubmit}
            onValueChange={setValue}
            onVoice={() => setVoiceOpen(true)}
            voiceDisabled={loading || missing || streaming || Boolean(closed)}
            placeholder={
              closed
                ? "Chat closed. Reopen to keep chatting."
                : editing
                  ? "Edit your message…"
                  : streaming
                    ? "Koda is replying…"
                    : "Ask anything, plan something, or paste a diff…"
            }
            sendLoading={providersLoading || loading}
            value={value}
          />
          <input
            accept="image/*,audio/*,.md,.mdx,.ts,.tsx,.js,.jsx,.json,.css,.html,.py,.rs,.go,.sql,.yaml,.yml,.txt,.csv"
            aria-label="Attach files"
            className="hidden"
            multiple
            onChange={(event) => void readFiles(event.target.files)}
            ref={fileInputRef}
            type="file"
          />
        </div>
      </div>

      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center bg-background/60 backdrop-blur-[2px]">
          <p className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lg">
            <Paperclip aria-hidden="true" className="size-4 text-muted-foreground" />
            Drop files to attach
          </p>
        </div>
      ) : null}

      <VoiceDialog
        onOpenChange={setVoiceOpen}
        onTranscript={(text) => {
          setValue((current) => {
            const existing = getComposerText(current).trim();
            return [
              {
                type: "text" as const,
                text: existing ? `${existing} ${text}` : text,
              },
            ];
          });
        }}
        open={voiceOpen}
      />
    </div>
  );
}

/** A locked thread: no new messages until the user reopens it. */
type ClosedChat = {
  reason: string;
  confidence: number;
  risk?: ChatRisk;
  at?: string;
  by?: "ai" | "user";
};

function closedFromRecord(record: ChatRecord): ClosedChat | null {
  if (!record.closed) return null;
  return {
    reason: record.closedReason ?? "This chat was closed.",
    confidence: record.closedConfidence ?? 1,
    ...(record.closedRisk ? { risk: record.closedRisk } : {}),
    ...(record.closedAt ? { at: record.closedAt } : {}),
    ...(record.closedBy ? { by: record.closedBy } : {}),
  };
}