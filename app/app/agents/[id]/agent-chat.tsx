"use client";

import {
  ArrowDown,
  ArrowLeft,
  Container,
  Crown,
  Moon,
  NotebookPen,
  Play,
  Plus,
  RadioTower,
  RefreshCw,
  Settings2,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { AgentMessage } from "@/components/agents/agent-message";
import { ShareAgentDialog } from "@/components/agents/share-agent-dialog";
import { ChatComposer } from "@/components/ai/chat-composer";
import { ContextMeter } from "@/components/ai/context-meter";
import { ModelPicker } from "@/components/ai/model-picker";
import { useDui } from "@/components/dui/use-dui";
import { VoiceDialog } from "@/components/ai/voice-dialog";
import { Button } from "@/components/ui/button";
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
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import {
  approveToolCall,
  fetchProviders,
  streamChat,
  updateTaskList,
  type ChatRequestBody,
  type ProviderBundle,
} from "@/lib/ai-client";
import {
  attachAgentSkills,
  createAgentSkill,
  deleteAgentSkill,
  dreamNow,
  fetchAgent,
  fetchAgentSkills,
  fetchWorkstation,
  updateAgent,
  wakeLifetime,
  workstationAction,
  type WorkstationStatus,
} from "@/lib/agents";
import { apiRequest } from "@/lib/api";
import { contextStats } from "@/lib/ai/context";
import { fetchMemories, refreshMemories } from "@/lib/memories";
import { outreachTargets, parseRelay } from "@/components/ai/message-parts";
import {
  announce,
  AGENT_CHANGED,
  AGENTS_UPDATED,
} from "@/lib/app-events";
import {
  selectionFrom,
  storedEffortIsCurrent,
  storeSelection,
  type ModelSelection,
} from "@/lib/model-selection";
import { modelDisplayName } from "@/lib/model-display";
import type { Skill } from "@/lib/skills/types";
import {
  CHIEF_OF_STAFF_TAG,
  isChiefOfStaff,
  type Agent,
  type Attachment,
  type ChatMessage,
  type MessagePart,
  type ProviderView,
  type ToolPart,
  type ToolTask,
} from "@/lib/types";
import { createThrottle } from "@/lib/throttle";

const LIFETIME_INTERVALS = [
  { label: "15 minutes", value: "15" },
  { label: "30 minutes", value: "30" },
  { label: "Every hour", value: "60" },
  { label: "Every 2 hours", value: "120" },
  { label: "Every 4 hours", value: "240" },
  { label: "Every 8 hours", value: "480" },
  { label: "Once a day", value: "1440" },
];

function isAbortError(cause: unknown) {
  return cause instanceof DOMException && cause.name === "AbortError";
}

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  }).catch(() => "");
}

function textOfParts(parts: MessagePart[]) {
  return parts
    .filter((part): part is Extract<MessagePart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function AgentChat() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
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
  const [value, setValue] = useState<ComposerValue>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [busyPartId, setBusyPartId] = useState<string | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState("0.7");
  const [dreaming, setDreaming] = useState(false);
  const [dreamSchedule, setDreamSchedule] = useState<
    "daily" | "weekly" | "manual"
  >("daily");
  const [learnedInstructions, setLearnedInstructions] = useState("");
  const [dreamingBusy, setDreamingBusy] = useState(false);
  const [dreamResult, setDreamResult] = useState("");
  const [memoryRefreshBusy, setMemoryRefreshBusy] = useState(false);
  const [memoryRefreshResult, setMemoryRefreshResult] = useState("");
  const [singleMemoryCount, setSingleMemoryCount] = useState<number | null>(
    null,
  );
  const [lifetimeEnabled, setLifetimeEnabled] = useState(false);
  const [lifetimeInterval, setLifetimeInterval] = useState("60");
  const [lifetimeBrief, setLifetimeBrief] = useState("");
  const [lifetimeBusy, setLifetimeBusy] = useState(false);
  const [lifetimeResult, setLifetimeResult] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [showJump, setShowJump] = useState(false);
  /** Chief of Staff tag: the coordination point other agents report to. */
  const [isChief, setIsChief] = useState(false);
  /** The agent's personal container workstation. */
  const [containerEnabled, setContainerEnabled] = useState(false);
  const [containerImage, setContainerImage] = useState("");
  const [workstation, setWorkstation] = useState<WorkstationStatus | null>(null);
  const [stationBusy, setStationBusy] = useState(false);
  /** Skills: user-attached globals + the agent's own authored ones. */
  const [attachedSkillIds, setAttachedSkillIds] = useState<string[]>([]);
  const [availableSkills, setAvailableSkills] = useState<Skill[]>([]);
  const [authoredSkills, setAuthoredSkills] = useState<Skill[]>([]);
  const [skillEditorOpen, setSkillEditorOpen] = useState(false);
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillInstructions, setNewSkillInstructions] = useState("");
  const [skillSaving, setSkillSaving] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const streamingRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);


  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);

  const hasText = getComposerText(value).trim().length > 0;
  const activeProvider = providers.find(
    (provider) => provider.id === selection.providerId,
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
  const displayMessages: ChatMessage[] =
    messages.length === 0 && agent?.message
      ? [
          {
            id: "agent-greeting",
            role: "assistant" as const,
            text: agent.message,
            createdAt: agent.updatedAt,
            status: "complete" as const,
          },
        ]
      : messages;
  const dui = useDui(displayMessages, id);

  const updateSelection = useCallback((patch: Partial<ModelSelection>) => {
    setSelection((current) => {
      const next = { ...current, ...patch };
      storeSelection(next);
      return next;
    });
  }, []);

  const reloadAgent = useCallback(async () => {
    try {
      const data = await fetchAgent(id);
      setAgent(data.agent);
      setMessages(data.agent.messages);
    } catch {
      // Keep the local thread if the refresh fails.
    }
  }, [id]);


  // An agent on shift writes into its own thread while the user is watching.
  useEffect(() => {
    if (!agent?.lifetime?.enabled || streaming) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void reloadAgent();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [agent?.lifetime?.enabled, reloadAgent, streaming]);

  const compactContext = useCallback(async () => {
    if (compacting) return;
    setCompacting(true);
    try {
      await apiRequest(`/api/agents/${id}/compact`, {
        method: "POST",
        body: JSON.stringify({
          providerId: selection.providerId,
          model: selection.model,
        }),
      });
      announce(AGENTS_UPDATED);
      toastManager.add({
        title: "Context compacted",
        description: "Older turns were summarized and kept as context.",
        type: "success",
      });
      await reloadAgent();
    } catch (cause) {
      toastManager.add({
        title: "Could not compact context",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setCompacting(false);
    }
  }, [compacting, id, reloadAgent, selection.model, selection.providerId]);

  const publish = useCallback((assistant: ChatMessage) => {
    setMessages((current) => {
      const next = {
        ...assistant,
        parts: assistant.parts ? [...assistant.parts] : undefined,
      };
      return current.some((message) => message.id === assistant.id)
        ? current.map((message) =>
            message.id === assistant.id ? next : message,
          )
        : [...current, next];
    });
  }, []);

  /** Coalesce token deltas; structural events flush immediately. */
  const publishSoon = useMemo(
    () =>
      createThrottle((assistant: ChatMessage) => {
        if (assistant.parts?.length) assistant.text = textOfParts(assistant.parts);
        publish(assistant);
      }, 80),
    [publish],
  );

  useEffect(() => () => publishSoon.cancel(), [publishSoon]);

  const runStream = useCallback(
    async (options: {
      body: ChatRequestBody;
      optimistic?: { message: ChatMessage; replaceFromIndex?: number };
    }) => {
      if (streamingRef.current) return;
      setStreaming(true);
      setError("");
      setNotice("");
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;
      streamingRef.current = true;

      if (options.optimistic) {
        const optimistic = options.optimistic;
        setMessages((current) => {
          if (typeof optimistic.replaceFromIndex === "number") {
            return [
              ...current.slice(0, optimistic.replaceFromIndex),
              optimistic.message,
            ];
          }
          return [...current, optimistic.message];
        });
      }

      let assistant: ChatMessage | null = null;
      try {
        const { message: finalMessage, error: streamError } = await streamChat(
          `/api/agents/${id}/messages`,
          options.body,
          {
            signal: controller.signal,
            onEvent: (event) => {
              if (event.type === "start") {
                if (!assistant) {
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
                  setMessages((current) =>
                    current.some((message) => message.id === assistant?.id)
                      ? current
                      : [...current, assistant as ChatMessage],
                  );
                }
                return;
              }
              if (event.type === "notice") {
                setNotice(event.message);
                return;
              }
              if (!assistant) return;
              const current = assistant;
              if (event.type === "reasoning-delta") {
                const parts = current.parts ?? [];
                const last = parts[parts.length - 1];
                if (last?.type === "reasoning") last.text += event.delta;
                else parts.push({ type: "reasoning", text: event.delta, durationMs: 0 });
                current.parts = parts;
                publishSoon.schedule(current);
                return;
              }
              if (event.type === "text-delta") {
                const parts = current.parts ?? [];
                const last = parts[parts.length - 1];
                if (last?.type === "text") last.text += event.delta;
                else parts.push({ type: "text", text: event.delta });
                current.parts = parts;
                publishSoon.schedule(current);
                return;
              }
              if (event.type === "tool-start" || event.type === "tool-result") {
                const parts = current.parts ?? [];
                const index = parts.findIndex(
                  (part) => part.type === "tool" && part.id === event.tool.id,
                );
                if (index >= 0) parts[index] = event.tool;
                else parts.push(event.tool);
                current.parts = parts;
                publishSoon.cancel();
                publish(current);
                return;
              }
              if (event.type === "usage") {
                current.usage = event.usage;
                publishSoon.cancel();
                publish(current);
                return;
              }
              if (event.type === "error") {
                setError(event.message);
                const parts = current.parts ?? [];
                if (
                  !parts.some(
                    (part) => part.type === "error" && part.message === event.message,
                  )
                ) {
                  parts.push({ type: "error", message: event.message });
                }
                current.parts = parts;
                current.status = "error";
                current.error = event.message;
                publishSoon.cancel();
                publish(current);
                return;
              }
              if (event.type === "done") {
                publishSoon.cancel();
                assistant = event.message;
                setMessages((currentMessages) =>
                  currentMessages.some((item) => item.id === event.message.id)
                    ? currentMessages.map((item) =>
                        item.id === event.message.id ? event.message : item,
                      )
                    : [...currentMessages, event.message],
                );
              }
            },
          },
        );
        if (finalMessage) {
          setMessages((currentMessages) =>
            currentMessages.some((item) => item.id === finalMessage.id)
              ? currentMessages.map((item) =>
                  item.id === finalMessage.id ? finalMessage : item,
                )
              : [...currentMessages, finalMessage],
          );
        }
        if (streamError) setError(streamError);
        announce(AGENTS_UPDATED);
        setAgent((current) =>
          current
            ? {
                ...current,
                message: finalMessage?.text.slice(0, 180) || current.message,
              }
            : current,
        );
      } catch (cause) {
        const pendingAssistant = assistant as unknown as ChatMessage | null;
        publishSoon.cancel();
        if (isAbortError(cause)) {
          if (pendingAssistant) {
            pendingAssistant.status = "stopped";
            publish(pendingAssistant);
          }
          window.setTimeout(() => void reloadAgent(), 450);
          return;
        }
        const message =
          cause instanceof Error ? cause.message : "Could not send that message.";
        setError(message);
        if (pendingAssistant) {
          pendingAssistant.status = "error";
          pendingAssistant.error = message;
          const parts = pendingAssistant.parts ?? [];
          parts.push({ type: "error", message });
          pendingAssistant.parts = parts;
          publish(pendingAssistant);
        }
        window.setTimeout(() => void reloadAgent(), 650);
      } finally {
        publishSoon.cancel();
        streamingRef.current = false;
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [id, publish, publishSoon, reloadAgent],
  );

  useEffect(() => {
    if (loadedRef.current === id) return;
    loadedRef.current = id;
    setLoading(true);
    setMissing(false);
    setError("");
    setMessages([]);
    setEditing(null);
    setValue([]);
    setAttachments([]);

    Promise.all([fetchProviders(), fetchAgent(id)])
      .then(([bundle, data]: [ProviderBundle, { agent: Agent }]) => {
        setProviders(bundle.providers);
        setModelNames(bundle.app.modelNames ?? {});
        setContextLimits(bundle.app.contextLimits ?? {});
        const nextAgent = data.agent;
        setAgent(nextAgent);
        setMessages(nextAgent.messages);
        setSystemPrompt(nextAgent.systemPrompt ?? "");
        setTemperature(String(nextAgent.temperature ?? bundle.app.temperature));
        setDreaming(nextAgent.dreaming);
        setDreamSchedule(nextAgent.dreamSchedule);
        setLearnedInstructions(nextAgent.learnedInstructions);
        setLifetimeEnabled(nextAgent.lifetime?.enabled === true);
        setLifetimeInterval(String(nextAgent.lifetime?.intervalMinutes ?? 60));
        setLifetimeBrief(nextAgent.lifetime?.brief ?? "");
        setIsChief(isChiefOfStaff(nextAgent));
        setContainerEnabled(nextAgent.container?.enabled === true);
        setContainerImage(nextAgent.container?.image ?? "");
        setAttachedSkillIds(nextAgent.skillIds ?? []);
        void fetchAgentSkills(id)
          .then((view) => {
            setAvailableSkills(view.skills.available);
            setAuthoredSkills(view.skills.authored);
          })
          .catch(() => undefined);
        void fetchWorkstation(id)
          .then((data) => setWorkstation(data.status))
          .catch(() => undefined);
        void fetchMemories({ scope: "single", ownerId: id })
          .then((data) => setSingleMemoryCount(data.memories.length))
          .catch(() => setSingleMemoryCount(null));
        const base = selectionFrom(bundle.providers, bundle.app);
        const nextSelection: ModelSelection = {
          providerId: nextAgent.providerId || base.providerId,
          model: nextAgent.model || base.model,
          effort: storedEffortIsCurrent(bundle.app)
            ? (nextAgent.effort ?? base.effort)
            : bundle.app.defaultEffort,
          effortDefault: bundle.app.defaultEffort,
          toolsEnabled: true,
        };
        setSelection(nextSelection);
        storeSelection(nextSelection);
        setLoading(false);
        setProvidersLoading(false);
      })
      .catch((cause: unknown) => {
        setMissing(true);
        setError(
          cause instanceof Error ? cause.message : "Could not load this agent",
        );
        setLoading(false);
        setProvidersLoading(false);
      });
    return () => {
      abortRef.current?.abort();
    };
  }, [id]);

  useEffect(() => {
    const onChanged = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          id: string;
          role?: string;
          name?: string;
          deleted?: boolean;
        }>
      ).detail;
      if (!detail || detail.id !== id) return;
      if (detail.deleted) {
        router.push("/app/agents");
        return;
      }
      setAgent((current) =>
        current
          ? {
              ...current,
              role: detail.role ?? current.role,
              name: detail.name ?? current.name,
            }
          : current,
      );
    };
    window.addEventListener(AGENT_CHANGED, onChanged);
    return () => window.removeEventListener(AGENT_CHANGED, onChanged);
  }, [id, router]);

  const agentId = agent?.id;
  useEffect(() => {
    if (!agentId || !selection.providerId || !selection.model) return;
    const timer = window.setTimeout(() => {
      void updateAgent(agentId, {
        providerId: selection.providerId,
        model: selection.model,
        effort: selection.effort,
      }).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    agentId,
    selection.providerId,
    selection.model,
    selection.effort,
  ]);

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
  }, [messages, streaming]);

  function onScroll() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    stickRef.current =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140;
    setShowJump(!stickRef.current);
  }

  function jumpToLatest() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    stickRef.current = true;
    setShowJump(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: reduce ? "auto" : "smooth",
    });
  }

  async function readFiles(files: FileList | null) {
    if (!files?.length) return;
    const next: Attachment[] = [];
    for (const file of Array.from(files).slice(0, 6 - attachments.length)) {
      if (file.size > 2 * 1024 * 1024) {
        toastManager.add({
          title: "File is too large",
          description: `${file.name} is over 2 MB.`,
          type: "error",
        });
        continue;
      }
      if (file.type.startsWith("image/")) {
        const dataUrl = await readDataUrl(file);
        if (!dataUrl) continue;
        next.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || "image/png",
          size: file.size,
          kind: "image",
          dataUrl,
        });
        continue;
      }
      if (file.type.startsWith("audio/")) {
        const dataUrl = await readDataUrl(file);
        if (!dataUrl) continue;
        next.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || "audio/webm",
          size: file.size,
          kind: "audio",
          dataUrl,
        });
        continue;
      }
      if (
        file.type.startsWith("text/") ||
        /\.(md|mdx|ts|tsx|js|jsx|json|css|html|py|rs|go|sql|yaml|yml|txt|csv)$/i.test(
          file.name,
        )
      ) {
        const text = await file.text().catch(() => "");
        if (!text.trim()) continue;
        next.push({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || "text/plain",
          size: file.size,
          kind: "text",
          text: text.slice(0, 120_000),
        });
      }
    }
    if (next.length) setAttachments((current) => [...current, ...next]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const handleSubmit = useCallback(
    (draft: ComposerValue) => {
      if (!agent || streamingRef.current) return;
      const text = getComposerText(draft).trim();
      if (!text && !attachments.length) return;
      const currentSelection = selection;
      if (!currentSelection.providerId || !currentSelection.model) {
        setError("Pick a model before sending.");
        return;
      }
      const sentAttachments = attachments;
      setAttachments([]);
      setValue([]);
      setError("");

      if (editing) {
        const optimistic: ChatMessage = {
          id: editing.id,
          role: "user",
          text: text || sentAttachments.map((item) => item.name).join(", "),
          createdAt: new Date().toISOString(),
          attachments: sentAttachments.length ? sentAttachments : undefined,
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
          },
          optimistic: {
            message: optimistic,
            replaceFromIndex: index >= 0 ? index : undefined,
          },
        });
        return;
      }

      void runStream({
        body: { ...currentSelection, text, attachments: sentAttachments },
        optimistic: {
          message: {
            id: `local-${Date.now()}`,
            role: "user",
            text: text || sentAttachments.map((item) => item.name).join(", "),
            createdAt: new Date().toISOString(),
            attachments: sentAttachments.length ? sentAttachments : undefined,
          },
        },
      });
    },
    [agent, attachments, editing, runStream, selection],
  );

  const sendPrompt = useCallback(
    (prompt: string) => {
      if (streamingRef.current) return;
      const text = prompt.trim();
      if (!text) return;
      const currentSelection = selection;
      if (!currentSelection.providerId || !currentSelection.model) {
        setError("Pick a model before sending.");
        return;
      }
      setEditing(null);
      setError("");
      const optimistic: ChatMessage = {
        id: `local-${Date.now()}`,
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      };
      void runStream({
        body: { ...currentSelection, text },
        optimistic: { message: optimistic },
      });
    },
    [runStream, selection],
  );

  const regenerate = useCallback(() => {
    if (streamingRef.current) return;
    const list = messagesRef.current;
    const index = [...list]
      .map((message, itemIndex) => ({ message, itemIndex }))
      .reverse()
      .find((item) => item.message.role === "assistant")?.itemIndex;
    if (index === undefined) return;
    setMessages(list.slice(0, index));
    void runStream({ body: { ...selection, regenerate: true } });
  }, [runStream, selection]);

  const startEdit = useCallback((message: ChatMessage) => {
    if (streamingRef.current) return;
    setEditing({ id: message.id, text: message.text });
    setValue([{ type: "text", text: message.text }]);
    setAttachments(message.attachments ?? []);
    setError("");
  }, []);

  const decide = useCallback(
    async (part: ToolPart, decision: "approved" | "rejected") => {
      const owner = messagesRef.current.find((message) =>
        message.parts?.some(
          (item) => item.type === "tool" && item.id === part.id,
        ),
      );
      if (!owner) return;
      setBusyPartId(part.id);
      try {
        const data = await approveToolCall(
          `/api/agents/${id}/messages`,
          owner.id,
          part.id,
          decision,
        );
        setMessages((current) =>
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
        setError(
          cause instanceof Error ? cause.message : "Could not record approval.",
        );
      } finally {
        setBusyPartId(null);
      }
    },
    [id],
  );

  const changeTasks = useCallback(
    async (part: ToolPart, tasks: ToolTask[]) => {
      const owner = messagesRef.current.find((message) =>
        message.parts?.some(
          (item) => item.type === "tool" && item.id === part.id,
        ),
      );
      if (!owner) return;
      setBusyPartId(part.id);
      try {
        const data = await updateTaskList(
          `/api/agents/${id}/messages`,
          owner.id,
          part.id,
          tasks,
        );
        setMessages((current) =>
          current.map((message) =>
            message.id === data.message.id ? data.message : message,
          ),
        );
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Could not save the task list.",
        );
      } finally {
        setBusyPartId(null);
      }
    },
    [id],
  );

  async function saveSettings() {
    if (!agent || saving) return;
    setSaving(true);
    try {
      const data = await updateAgent(agent.id, {
        systemPrompt,
        temperature: Math.min(2, Math.max(0, Number(temperature) || 0.7)),
        providerId: selection.providerId,
        model: selection.model,
        effort: selection.effort,
        dreaming,
        dreamSchedule,
        learnedInstructions,
        lifetime: {
          enabled: lifetimeEnabled,
          intervalMinutes: Number(lifetimeInterval) || 60,
          brief: lifetimeBrief,
        },
        tags: isChief ? [CHIEF_OF_STAFF_TAG] : [],
        container: {
          enabled: containerEnabled,
          image: containerImage.trim() || undefined,
        },
        skillIds: attachedSkillIds,
      });
      setAgent(data.agent);
      setSettingsOpen(false);
      announce(AGENTS_UPDATED);
      if (isChief) {
        toastManager.add({
          title: "Chief of Staff assigned",
          description: `${data.agent.name} is now the agent others report to. Other agents' tags were cleared.`,
          type: "success",
        });
      } else {
        toastManager.add({
          title: "Agent updated",
          description: "The new instructions are live for the next reply.",
          type: "success",
        });
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save the agent.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function refreshSkillsView() {
    try {
      const view = await fetchAgentSkills(id);
      setAvailableSkills(view.skills.available);
      setAuthoredSkills(view.skills.authored);
    } catch {
      // Keep the current lists on failure.
    }
  }

  async function toggleAttachedSkill(skillId: string) {
    const next = attachedSkillIds.includes(skillId)
      ? attachedSkillIds.filter((item) => item !== skillId)
      : [...attachedSkillIds, skillId];
    setAttachedSkillIds(next);
    try {
      await attachAgentSkills(id, {
        attach: attachedSkillIds.includes(skillId) ? [] : [skillId],
        detach: attachedSkillIds.includes(skillId) ? [skillId] : [],
      });
    } catch {
      setAttachedSkillIds(attachedSkillIds);
    }
  }

  async function saveNewSkill() {
    if (skillSaving) return;
    setSkillSaving(true);
    try {
      await createAgentSkill(id, {
        name: newSkillName,
        instructions: newSkillInstructions,
      });
      setNewSkillName("");
      setNewSkillInstructions("");
      setSkillEditorOpen(false);
      await refreshSkillsView();
      toastManager.add({
        title: "Skill added",
        description: "The agent can load it with use_skill.",
        type: "success",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not save the skill",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setSkillSaving(false);
    }
  }

  async function removeAgentSkill(skillId: string) {
    try {
      await deleteAgentSkill(id, skillId);
      await refreshSkillsView();
    } catch (cause) {
      toastManager.add({
        title: "Could not remove the skill",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  async function stationAction(action: "start" | "stop") {
    if (stationBusy) return;
    setStationBusy(true);
    try {
      const data = await workstationAction(id, action);
      setWorkstation(data.status);
    } catch (cause) {
      toastManager.add({
        title: action === "start" ? "Could not start the workstation" : "Could not stop the workstation",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setStationBusy(false);
    }
  }

  async function wakeNow() {
    if (!agent || lifetimeBusy) return;
    setLifetimeBusy(true);
    setLifetimeResult("");
    try {
      if (!agent.lifetime?.enabled) {
        const updated = await updateAgent(agent.id, {
          lifetime: {
            enabled: true,
            intervalMinutes: Number(lifetimeInterval) || 60,
            brief: lifetimeBrief,
          },
        });
        setAgent(updated.agent);
      }
      const data = await wakeLifetime(agent.id);
      setLifetimeResult(data.summary);
      setAgent(data.agent);
      setMessages(data.agent.messages);
      announce(AGENTS_UPDATED);
      toastManager.add({
        title:
          data.status === "acted"
            ? "Check-in finished"
            : data.status === "idle"
              ? "Nothing needed doing"
              : "Check-in did not finish",
        description: data.summary.slice(0, 220),
        type: data.ok ? "success" : "error",
      });
    } catch (cause) {
      setLifetimeResult(
        cause instanceof Error ? cause.message : "Could not check in.",
      );
    } finally {
      setLifetimeBusy(false);
    }
  }

  async function refreshMemoryNow() {
    if (!agent || memoryRefreshBusy) return;
    setMemoryRefreshBusy(true);
    setMemoryRefreshResult("");
    try {
      const data = await refreshMemories({ agentId: agent.id });
      if (!data.ok) throw new Error(data.error ?? "Memory refresh failed.");
      setMemoryRefreshResult(
        `${data.summary} · ${data.added} added, ${data.updated} updated, ${data.merged} merged, ${data.skipped} skipped.`,
      );
      const [fresh, single] = await Promise.all([
        fetchAgent(agent.id),
        fetchMemories({ scope: "single", ownerId: agent.id }),
      ]);
      setAgent(fresh.agent);
      setSingleMemoryCount(single.memories.length);
      announce(AGENTS_UPDATED);
    } catch (cause) {
      setMemoryRefreshResult(
        cause instanceof Error
          ? cause.message
          : "Could not refresh memory right now.",
      );
    } finally {
      setMemoryRefreshBusy(false);
    }
  }

  async function runDreamNow() {
    if (!agent || dreamingBusy) return;
    setDreamingBusy(true);
    setDreamResult("");
    try {
      const data = await dreamNow(agent.id);
      if (!data.ok) throw new Error(data.error ?? "Dreaming failed.");
      const skillNote =
        data.skillsAdded || data.skillsUpdated
          ? `, ${data.skillsAdded ?? 0} skill kept, ${data.skillsUpdated ?? 0} skill updates`
          : "";
      setDreamResult(
        `${data.summary} · kept ${data.added}, updated ${data.updated}${data.merged ? `, merged ${data.merged}` : ""}, skipped ${data.skipped}${skillNote}`,
      );
      if (typeof data.instructions === "string") {
        setLearnedInstructions(data.instructions);
      }
      announce(AGENTS_UPDATED);
      toastManager.add({
        title: "Dream complete",
        description: `${data.added} memory kept, ${data.updated} updated${
          data.skillsAdded ? `, ${data.skillsAdded} skill minted` : ""
        }.`,
        type: "success",
      });
      await reloadAgent();
      await refreshSkillsView().catch(() => undefined);
    } catch (cause) {
      setDreamResult(
        cause instanceof Error ? cause.message : "Could not dream right now.",
      );
    } finally {
      setDreamingBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="agents-theme flex h-full items-center justify-center bg-background text-sm text-muted-foreground">
        Loading agent…
      </div>
    );
  }

  if (missing || !agent) {
    return (
      <div className="agents-theme flex h-full flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm font-medium">This agent could not be found.</p>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          {error || "It may have been removed, or the link is wrong."}
        </p>
        <Button render={<Link href="/app/agents" />} size="sm" variant="outline">
          Back to agents
        </Button>
      </div>
    );
  }

  // Recipients messaged so far, so incoming relays can be labelled as
  // answers ("Update from") versus unsolicited notes ("Message from").
  const outreachSoFar = new Set<string>();

  return (
    <div className="agents-theme relative flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-3 py-2 sm:px-4">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <AgentAvatar agent={agent} size={32} />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-semibold leading-5">
            <span className="truncate">{agent.name}</span>
            {isChiefOfStaff(agent) ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-400/15 px-1.5 py-px text-[9px] font-medium text-amber-300">
                <Crown aria-hidden="true" className="size-2.5" />
                Chief of Staff
              </span>
            ) : null}
            {agent.lifetime?.enabled ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-success/10 px-1.5 py-px text-[9px] font-medium text-success-foreground">
                <span
                  aria-hidden="true"
                  className="size-1.5 animate-pulse rounded-full bg-success"
                />
                On shift
              </span>
            ) : null}
          </p>
        </div>
        <Button
          aria-label="Share to marketplace"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setShareOpen(true)}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <Share2 aria-hidden="true" />
        </Button>
        <Button
          aria-label="Agent settings"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setSettingsOpen(true)}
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
            {displayMessages.length === 0 ? (
              <p className="pt-12 text-center text-sm text-muted-foreground">
                Send {agent.name} a message to get started.
              </p>
            ) : (
              displayMessages.map((message, index) => {
                const relay =
                  message.role === "user" ? parseRelay(message.text) : null;
                const isReply = relay
                  ? outreachSoFar.has(relay.sender)
                  : undefined;
                const prev = index > 0 ? displayMessages[index - 1] : null;
                const prevRelay =
                  prev && prev.role === "user" ? parseRelay(prev.text) : null;
                const backToBack = Boolean(
                  prevRelay ||
                    (prev &&
                      prev.role === "assistant" &&
                      outreachTargets(prev).length > 0),
                );
                if (message.role === "assistant") {
                  for (const target of outreachTargets(message)) {
                    outreachSoFar.add(target);
                  }
                }
                return (
                  <AgentMessage
                    agent={agent}
                    busyPartId={busyPartId}
                    duiDefinitions={dui.definitions}
                    duiSurfaces={dui.surfaces}
                    backToBack={backToBack}
                    isLast={index === displayMessages.length - 1}
                    isReply={isReply}
                    key={message.id}
                    message={message}
                    onDecide={decide}
                    onEdit={message.role === "user" ? startEdit : undefined}
                    onUiAction={sendPrompt}
                    onRegenerate={
                      message.role === "assistant" &&
                      index === displayMessages.length - 1 &&
                      messages.length > 0
                        ? regenerate
                        : undefined
                    }
                    onTasksChange={changeTasks}
                    streaming={
                      streaming &&
                      message.role === "assistant" &&
                      index === displayMessages.length - 1
                    }
                    uiBusy={streaming}
                  />
                );
              })
            )}

            {notice ? (
              <p className="rounded-lg border border-info/24 bg-info/8 px-3 py-2 text-[12px] leading-relaxed text-foreground/80">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12px] leading-relaxed text-destructive-foreground">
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

        {/* Soft edge under the thread, and the jump-to-latest pill. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-linear-to-t from-background via-background/70 to-transparent" />
        {showJump ? (
          <button
            aria-label="Jump to latest messages"
            className="ag-fab absolute bottom-3 left-1/2 z-20 -ml-5 grid size-10 place-items-center rounded-full border border-border bg-popover/80 text-foreground shadow-lg backdrop-blur-md transition-colors duration-150 hover:bg-popover"
            onClick={jumpToLatest}
            type="button"
          >
            <ArrowDown aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="relative z-20 shrink-0 px-4 pb-4 pt-1 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer
            allowEmpty={attachments.length > 0}
            ariaLabel={`Message ${agent.name}`}
            attachments={attachments}
            banner={
              editing ? (
                <div className="mb-2 flex items-center gap-2 rounded-lg border border-info/24 bg-info/8 px-3 py-1.5 text-[11px] text-info-foreground">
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
            busy={streaming}
            canSend={hasText || attachments.length > 0}
            contextMeter={
              <ContextMeter
                compacting={compacting}
                messages={messages}
                onCompact={
                  messages.length > 2 ? () => void compactContext() : undefined
                }
                stats={context}
              />
            }
            footerNote={`${agent.name} is an AI assistant. It may produce inaccurate or offensive content. Use with caution.`}
            inputDisabled={streaming}
            modelPicker={
              <ModelPicker
                disabled={providersLoading}
                effort={selection.effort}
                model={selection.model}
                modelNames={modelNames}
                onEffortChange={(effort) => updateSelection({ effort })}
                onModelChange={(model) => updateSelection({ model })}
                onProviderChange={(providerId) => {
                  const provider = providers.find(
                    (item) => item.id === providerId,
                  );
                  updateSelection({
                    providerId,
                    model: provider?.defaultModel || provider?.models[0] || "",
                  });
                }}
                onProvidersChanged={setProviders}
                providerId={selection.providerId}
                providers={providers}
              />
            }
            onAttach={() => fileInputRef.current?.click()}
            attachDisabled={streaming || attachments.length >= 6}
            onRemoveAttachment={(attachmentId) =>
              setAttachments((current) =>
                current.filter((item) => item.id !== attachmentId),
              )
            }
            onStop={() => abortRef.current?.abort()}
            onSubmit={handleSubmit}
            onValueChange={setValue}
            onVoice={() => setVoiceOpen(true)}
            voiceDisabled={streaming}
            placeholder={
              editing
                ? "Edit your message…"
                : streaming
                  ? `${agent.name} is replying…`
                  : `Message ${agent.name}…`
            }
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

      <Dialog onOpenChange={setSettingsOpen} open={settingsOpen}>
        <DialogPopup>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveSettings();
            }}
          >
            <DialogHeader>
              <DialogTitle>{agent.name} settings</DialogTitle>
              <DialogDescription>
                Shape how {agent.name} answers. Model selection lives in the
                header.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex max-h-[58dvh] flex-col gap-4 overflow-y-auto">
              <Field>
                <FieldLabel htmlFor="agent-system">System prompt</FieldLabel>
                <Textarea
                  aria-describedby="agent-system-hint"
                  id="agent-system"
                  onChange={(event) => setSystemPrompt(event.target.value)}
                  placeholder={`You are ${agent.name}, the user's ${agent.role.toLowerCase()}…`}
                  rows={6}
                  value={systemPrompt}
                />
                <FieldDescription id="agent-system-hint">
                  Added after Koda&apos;s base instructions. Leave empty to use the
                  workspace prompt.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="agent-temp">Temperature</FieldLabel>
                <Input
                  id="agent-temp"
                  max={2}
                  min={0}
                  onChange={(event) => setTemperature(event.target.value)}
                  step={0.1}
                  type="number"
                  value={temperature}
                />
                <FieldDescription>
                  0 is focused and deterministic; 2 is adventurous.
                </FieldDescription>
              </Field>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50 text-amber-500">
                    <Crown aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Chief of Staff</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                          The coordination point other agents report to. Only
                          one agent holds the tag; handoffs land in its chat.
                        </p>
                      </div>
                      <Switch
                        aria-label="Make this agent the Chief of Staff"
                        checked={isChief}
                        onCheckedChange={setIsChief}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50">
                    <Container aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Workstation</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                          A personal Docker container this agent works in —
                          code, files, and reruns persist between messages.
                          Finished work can be pushed to Artifacts.
                        </p>
                      </div>
                      <Switch
                        aria-label="Give this agent a container workstation"
                        checked={containerEnabled}
                        onCheckedChange={setContainerEnabled}
                      />
                    </div>
                    {containerEnabled ? (
                      <>
                        <Field className="mt-3">
                          <FieldLabel htmlFor="agent-container-image">
                            Image
                          </FieldLabel>
                          <Input
                            id="agent-container-image"
                            onChange={(event) =>
                              setContainerImage(event.target.value)
                            }
                            placeholder="python:3.12-slim"
                            value={containerImage}
                          />
                          <FieldDescription>
                            Any Docker image. It is pulled on first use.{" "}
                            {workstation?.driver === "docker"
                              ? "Docker is reachable."
                              : workstation?.driver === "unavailable"
                                ? "Docker is not reachable right now."
                                : ""}
                          </FieldDescription>
                        </Field>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Button
                            loading={stationBusy}
                            onClick={() => void stationAction("start")}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <Container aria-hidden="true" />
                            {workstation?.running ? "Restart" : "Start"}
                          </Button>
                          {workstation?.running ? (
                            <Button
                              disabled={stationBusy}
                              onClick={() => void stationAction("stop")}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Stop
                            </Button>
                          ) : null}
                          <span className="text-[10.5px] text-muted-foreground">
                            {workstation?.running
                              ? `Running · idle for ${Math.max(
                                  1,
                                  Math.round(
                                    (workstation.idleTtlMs ?? 0) / 60_000,
                                  ),
                                )} min before it's parked`
                              : workstation?.driver === "unavailable"
                                ? "Waiting for Docker"
                                : "Not running — starts on first use"}
                          </span>
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50">
                    <Sparkles aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Skills</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      This agent sees its own skills: built-in, the ones you
                      attach here, and the ones it minted itself while
                      dreaming.
                    </p>

                    <div className="mt-2.5 flex flex-col gap-1">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                        Given by you
                      </p>
                      {availableSkills.length ? (
                        availableSkills.map((skill) => (
                          <label
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-2 py-1.5"
                            key={skill.id}
                          >
                            <input
                              checked={attachedSkillIds.includes(skill.id)}
                              className="size-3.5 accent-[var(--accent)]"
                              onChange={() => void toggleAttachedSkill(skill.id)}
                              type="checkbox"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12px] font-medium text-foreground">
                                {skill.name}
                              </span>
                              <span className="block truncate text-[10.5px] text-muted-foreground">
                                {skill.description}
                              </span>
                            </span>
                          </label>
                        ))
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          No workspace skills yet. Create some in Settings →
                          Skills and attach them here.
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex flex-col gap-1">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                        Made by this agent
                      </p>
                      {authoredSkills.length ? (
                        authoredSkills.map((skill) => (
                          <div
                            className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-2 py-1.5"
                            key={skill.id}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[12px] font-medium text-foreground">
                                  {skill.name}
                                </span>
                                <span className="shrink-0 rounded-full bg-muted px-1.5 py-px font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                                  {skill.kind === "routine" ? "Routine" : "Skill"}
                                </span>
                                {skill.useCount ? (
                                  <span className="shrink-0 text-[9.5px] tabular-nums text-muted-foreground/70">
                                    {skill.useCount}×
                                  </span>
                                ) : null}
                              </span>
                              <span className="block truncate text-[10.5px] text-muted-foreground">
                                {skill.kind === "routine" && skill.trigger
                                  ? `${skill.trigger} · ${skill.description}`
                                  : skill.description}
                              </span>
                            </span>
                            <Button
                              aria-label={`Remove ${skill.name}`}
                              onClick={() => void removeAgentSkill(skill.id)}
                              size="icon-xs"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                        ))
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          None yet. Dreaming mints skills and routines for
                          repetitive work.
                        </p>
                      )}
                    </div>

                    {skillEditorOpen ? (
                      <div className="mt-2.5 rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <Field>
                          <FieldLabel htmlFor="agent-skill-name">
                            New skill name
                          </FieldLabel>
                          <Input
                            id="agent-skill-name"
                            onChange={(event) =>
                              setNewSkillName(event.target.value)
                            }
                            placeholder="Release checklist"
                            value={newSkillName}
                          />
                        </Field>
                        <Field className="mt-2">
                          <FieldLabel htmlFor="agent-skill-body">
                            Instructions
                          </FieldLabel>
                          <Textarea
                            id="agent-skill-body"
                            onChange={(event) =>
                              setNewSkillInstructions(event.target.value)
                            }
                            placeholder="Step-by-step procedure this agent can follow…"
                            rows={4}
                            value={newSkillInstructions}
                          />
                        </Field>
                        <div className="mt-2 flex items-center gap-2">
                          <Button
                            loading={skillSaving}
                            onClick={() => void saveNewSkill()}
                            size="sm"
                            type="button"
                          >
                            Save skill
                          </Button>
                          <Button
                            onClick={() => setSkillEditorOpen(false)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        className="mt-2.5"
                        onClick={() => setSkillEditorOpen(true)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Plus aria-hidden="true" />
                        Write a skill for this agent
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50">
                    <Moon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Dreaming</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                          Reviews recent logs and notes to keep long-term facts
                          and patterns — and to refine its own instructions.
                        </p>
                      </div>
                      <Switch
                        aria-label="Enable dreaming"
                        checked={dreaming}
                        onCheckedChange={setDreaming}
                      />
                    </div>
                    <Field className="mt-3">
                      <FieldLabel>Schedule</FieldLabel>
                      <Select
                        items={[
                          { label: "Daily", value: "daily" },
                          { label: "Weekly", value: "weekly" },
                          { label: "Manual only", value: "manual" },
                        ]}
                        onValueChange={(next) => {
                          const value = (
                            next as { value?: "daily" | "weekly" | "manual" } | null
                          )?.value;
                          if (value) setDreamSchedule(value);
                        }}
                        value={[
                          { label: "Daily", value: "daily" },
                          { label: "Weekly", value: "weekly" },
                          { label: "Manual only", value: "manual" },
                        ].find((item) => item.value === dreamSchedule) ?? null}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value={{ label: "Daily", value: "daily" }}>
                            Daily
                          </SelectItem>
                          <SelectItem value={{ label: "Weekly", value: "weekly" }}>
                            Weekly
                          </SelectItem>
                          <SelectItem
                            value={{ label: "Manual only", value: "manual" }}
                          >
                            Manual only
                          </SelectItem>
                        </SelectPopup>
                      </Select>
                    </Field>
                    <Field className="mt-3">
                      <FieldLabel htmlFor="agent-learned">
                        Learned instructions
                      </FieldLabel>
                      <Textarea
                        id="agent-learned"
                        onChange={(event) =>
                          setLearnedInstructions(event.target.value)
                        }
                        placeholder="Written by this agent while dreaming…"
                        rows={4}
                        value={learnedInstructions}
                      />
                      <FieldDescription>
                        Appended after your instructions on every reply. Edit or
                        clear to reset what the agent learned.
                      </FieldDescription>
                    </Field>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        loading={dreamingBusy}
                        onClick={() => void runDreamNow()}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Moon aria-hidden="true" />
                        Dream now
                      </Button>
                      {agent.lastDreamAt ? (
                        <span className="text-[10.5px] text-muted-foreground">
                          Last dream {new Date(agent.lastDreamAt).toLocaleString()}
                        </span>
                      ) : null}
                    </div>
                    {dreamResult ? (
                      <p className="mt-2 rounded-lg border bg-muted/30 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {dreamResult}
                      </p>
                    ) : agent.lastDreamSummary ? (
                      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                        {agent.lastDreamSummary}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50">
                    <NotebookPen aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">Memory</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      Revisits recent chats and keeps what still matters: global
                      facts plus the single memories this agent owns. Runs
                      automatically about once a day.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        loading={memoryRefreshBusy}
                        onClick={() => void refreshMemoryNow()}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <RefreshCw aria-hidden="true" />
                        Refresh memory
                      </Button>
                      {singleMemoryCount !== null ? (
                        <span className="text-[10.5px] text-muted-foreground">
                          {singleMemoryCount} single{" "}
                          {singleMemoryCount === 1 ? "memory" : "memories"}
                        </span>
                      ) : null}
                      {agent.lastMemoryRefreshAt ? (
                        <span className="text-[10.5px] text-muted-foreground">
                          Last refresh{" "}
                          {new Date(agent.lastMemoryRefreshAt).toLocaleString()}
                        </span>
                      ) : null}
                    </div>
                    {memoryRefreshResult ? (
                      <p className="mt-2 rounded-lg border bg-muted/30 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {memoryRefreshResult}
                      </p>
                    ) : agent.lastMemoryRefreshSummary ? (
                      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                        {agent.lastMemoryRefreshSummary}
                        {agent.memoryRefreshLastError
                          ? ` · Last error: ${agent.memoryRefreshLastError}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="-mx-1 border-t pt-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/50">
                    <RadioTower aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Lifetime mode</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                          Wakes on its own cadence, reviews the workspace, and
                          decides whether there is useful work to do. Idle
                          check-ins stay quiet.
                        </p>
                      </div>
                      <Switch
                        aria-label="Enable lifetime mode"
                        checked={lifetimeEnabled}
                        onCheckedChange={setLifetimeEnabled}
                      />
                    </div>
                    {lifetimeEnabled ? (
                      <>
                        <Field className="mt-3">
                          <FieldLabel htmlFor="agent-lifetime-interval">
                            Check in every
                          </FieldLabel>
                          <Select
                            items={LIFETIME_INTERVALS}
                            onValueChange={(next) => {
                              const value = (
                                next as { value?: string } | null
                              )?.value;
                              if (value) setLifetimeInterval(value);
                            }}
                            value={
                              LIFETIME_INTERVALS.find(
                                (item) => item.value === lifetimeInterval,
                              ) ?? null
                            }
                          >
                            <SelectTrigger id="agent-lifetime-interval">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectPopup>
                              {LIFETIME_INTERVALS.map((item) => (
                                <SelectItem key={item.value} value={item}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                          <FieldDescription>
                            Cheap triage runs first; a full work turn only
                            happens when something needs doing.
                          </FieldDescription>
                        </Field>
                        <Field className="mt-3">
                          <FieldLabel htmlFor="agent-lifetime-brief">
                            Standing brief
                          </FieldLabel>
                          <Textarea
                            id="agent-lifetime-brief"
                            onChange={(event) =>
                              setLifetimeBrief(event.target.value)
                            }
                            placeholder="Watch for handoffs, keep the deploy notes current, and flag anything overdue."
                            rows={3}
                            value={lifetimeBrief}
                          />
                          <FieldDescription>
                            What to watch and own while on shift. It can also
                            create its own schedules with the Schedules tool.
                          </FieldDescription>
                        </Field>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Button
                            loading={lifetimeBusy}
                            onClick={() => void wakeNow()}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <Play aria-hidden="true" />
                            Check in now
                          </Button>
                          {agent.lifetimeNextAt ? (
                            <span className="text-[10.5px] text-muted-foreground">
                              Next {new Date(agent.lifetimeNextAt).toLocaleString()}
                            </span>
                          ) : null}
                        </div>
                        {lifetimeResult ? (
                          <p className="mt-2 rounded-lg border bg-muted/30 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                            {lifetimeResult}
                          </p>
                        ) : agent.lifetimeLastSummary ? (
                          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                            Last {agent.lifetimeLastAt
                              ? new Date(agent.lifetimeLastAt).toLocaleString()
                              : "check-in"}
                            : {agent.lifetimeLastSummary}
                          </p>
                        ) : null}
                        <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/60">
                          {agent.lifetimeRuns} check-ins ·{" "}
                          {agent.lifetimeFailures} failures
                        </p>
                        {agent.lifetimeActivity.length ? (
                          <ul className="mt-2 flex flex-col gap-1">
                            {agent.lifetimeActivity
                              .slice(-3)
                              .reverse()
                              .map((entry) => (
                                <li
                                  className="flex items-start gap-2 text-[10.5px] leading-relaxed text-muted-foreground"
                                  key={`${entry.at}-${entry.status}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={
                                      entry.status === "acted"
                                        ? "mt-1.5 size-1.5 shrink-0 rounded-full bg-success"
                                        : entry.status === "error"
                                          ? "mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive"
                                          : "mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40"
                                    }
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground/60">
                                      {entry.status}
                                    </span>{" "}
                                    {entry.summary}
                                  </span>
                                </li>
                              ))}
                          </ul>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Provider: {activeProvider?.name ?? "not selected"} · model:{" "}
                {selection.model
                  ? modelDisplayName(selection.model, modelNames)
                  : "not selected"}
              </p>
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setSettingsOpen(false)}
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button loading={saving} type="submit">
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {shareOpen ? (
        <ShareAgentDialog
          agent={agent}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </div>
  );
}
