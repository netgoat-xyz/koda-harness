"use client";

import {
  CircleAlertIcon,
  Compass,
  FileText,
  GitCompareArrows,
  ListChecks,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Source_Serif_4 } from "next/font/google";
import { ModelPicker } from "@/components/ai/model-picker";
import { ChatComposer } from "@/components/ai/chat-composer";
import { VoiceDialog } from "@/components/ai/voice-dialog";
import { Button } from "@/components/ui/button";
import { chatHref, createChatSlug, stashPendingChat } from "@/lib/chat-route";
import {
  type ComposerValue,
  getComposerText,
} from "@/components/ui/composer";
import { fetchProviders } from "@/lib/ai-client";
import { selectionFrom, storeSelection, type ModelSelection } from "@/lib/model-selection";
import type { ProviderView } from "@/lib/types";
import { cn } from "@/lib/utils";

const serif = Source_Serif_4({ subsets: ["latin"] });

type LandingMessage = {
  id: number;
  text: string;
};

function getGreeting() {
  const h = new Date().getHours();
  if (h < 5) return "Still up?";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

const SUGGESTIONS = [
  { icon: FileText, label: "Draft a launch plan", prompt: "Draft a launch plan for my current project, with milestones and owners." },
  { icon: GitCompareArrows, label: "Review my latest diff", prompt: "Review my latest diff and flag anything risky before it ships." },
  { icon: ListChecks, label: "Summarize recent decisions", prompt: "Summarize the decisions we've made recently and what's still open." },
  { icon: Compass, label: "What should I work on next?", prompt: "Based on my workspace, what should I work on next and why?" },
];

/**
 * The composer dock animation runs for `--duration-very-slow`. Wait for it
 * (plus a small paint buffer) before leaving the landing page.
 */
function chatRedirectDelay() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--duration-very-slow")
    .trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 500;
  return raw.endsWith("ms") ? value : value * 1000;
}

const subscribeToNothing = () => () => {};

export default function NewChatPage() {
  const router = useRouter();
  const [value, setValue] = useState<ComposerValue>([]);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "error">("info");
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [modelNames, setModelNames] = useState<Record<string, string>>({});
  const [providersLoading, setProvidersLoading] = useState(true);
  const [selection, setSelection] = useState<ModelSelection>({
    providerId: "",
    model: "",
    effort: "medium",
    toolsEnabled: true,
  });
  const [voiceOpen, setVoiceOpen] = useState(false);
  const greeting = useSyncExternalStore(
    subscribeToNothing,
    getGreeting,
    () => "Hello",
  );

  const [messages, setMessages] = useState<LandingMessage[]>([]);
  const [started, setStarted] = useState(false);
  const [redirectTo, setRedirectTo] = useState<string | null>(null);
  const [measured, setMeasured] = useState(false);
  const [dockOffset, setDockOffset] = useState(0);
  const [dockHeight, setDockHeight] = useState(0);
  /** Ephemeral agent swarm for the first message. */
  const [swarm, setSwarm] = useState(false);

  const dockRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nextId = useRef(0);

  const hasText = getComposerText(value).trim().length > 0;
  const noticeIsError = notice !== "" && noticeTone === "error";

  useEffect(() => {
    let cancelled = false;
    fetchProviders()
      .then((bundle) => {
        if (cancelled) return;
        setProviders(bundle.providers);
        setModelNames(bundle.app.modelNames ?? {});
        const next = selectionFrom(bundle.providers, bundle.app);
        setSelection(next);
        storeSelection(next);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setNoticeTone("error");
        setNotice(
          cause instanceof Error ? cause.message : "Could not load providers.",
        );
      })
      .finally(() => {
        if (!cancelled) setProvidersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const measure = useCallback(() => {
    const dock = dockRef.current;
    const composer = composerRef.current;
    const spacer = spacerRef.current;
    if (!dock || !composer || !spacer) return;

    spacer.style.height = `${composer.offsetHeight}px`;
    setDockOffset(
      spacer.getBoundingClientRect().top - dock.getBoundingClientRect().top,
    );
    setDockHeight(dock.offsetHeight);
    setMeasured(true);
  }, []);

  useLayoutEffect(() => {
    if (started) return;

    measure();

    const observer = new ResizeObserver(measure);
    if (composerRef.current) observer.observe(composerRef.current);
    window.addEventListener("resize", measure);
    // The serif greeting loads async; re-measure once fonts settle.
    void document.fonts?.ready.then(measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, started]);

  useEffect(() => {
    if (!started) return;
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages.length, started]);

  // Once the composer has finished docking, continue into the chat route.
  useEffect(() => {
    if (!redirectTo) return;
    const timer = window.setTimeout(() => {
      setRedirectTo(null);
      router.push(chatHref(redirectTo));
    }, chatRedirectDelay() + 50);
    return () => window.clearTimeout(timer);
  }, [redirectTo, router]);

  function updateSelection(patch: Partial<ModelSelection>) {
    setSelection((current) => {
      const next = { ...current, ...patch };
      storeSelection(next);
      return next;
    });
  }

  function applySuggestion(prompt: string) {
    if (started) return;
    setValue([{ type: "text", text: prompt }]);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    requestAnimationFrame(() => {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    });
  }

  function handleSubmit(draft: ComposerValue) {
    if (started) return;
    const text = getComposerText(draft).trim();
    if (!text) return;
    const current = selection;
    if (!current.providerId || !current.model) {
      setNoticeTone("error");
      setNotice("Connect a provider or pick a model first.");
      return;
    }

    const { createdAt, slug } = createChatSlug();
    stashPendingChat(slug, { text, createdAt, ...current, swarm });

    setMessages((prev) => [...prev, { id: nextId.current++, text }]);
    setValue([]);
    setNotice("");
    setNoticeTone("info");
    setDockOffset(0);
    setStarted(true);
    setRedirectTo(slug);
  }

  return (
    <div className="relative h-full min-h-0 overflow-hidden bg-background text-foreground">
      {/* Conversation */}
      <div ref={scrollRef} className="absolute inset-0 overflow-y-auto">
        <div
          className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-6"
          style={{ paddingBottom: dockHeight + 28 }}
        >
          {messages.map((message) => (
            <div key={message.id} className="chat-message flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md bg-secondary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-secondary-foreground">
                {message.text}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Hero — greeting, suggestion chips, and status */}
      <div
        aria-hidden={started}
        className={cn(
          "chat-hero absolute inset-0 z-10 flex flex-col items-center justify-center px-4",
          started
            ? "pointer-events-none -translate-y-1.5 opacity-0"
            : "translate-y-0 opacity-100",
        )}
        inert={started}
      >
        <div className="flex w-full max-w-2xl flex-col items-center">
          <h1
            className={cn(
              serif.className,
              "text-center text-4xl tracking-tight text-balance sm:text-[40px]",
            )}
          >
            {greeting}
          </h1>
          <p className="mt-2 text-center text-[13px] text-muted-foreground">
            What should the crew take off your plate?
          </p>

          <div className="mt-7 flex w-full flex-wrap items-center justify-center gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <Button
                className="rounded-full text-muted-foreground hover:text-foreground"
                key={suggestion.label}
                onClick={() => applySuggestion(suggestion.prompt)}
                size="sm"
                type="button"
                variant="outline"
              >
                <suggestion.icon aria-hidden="true" />
                {suggestion.label}
              </Button>
            ))}
          </div>

          {/* Reserves the composer's spot in the hero stack */}
          <div ref={spacerRef} aria-hidden="true" className="w-full" />
        </div>
      </div>

      {/* Composer dock — the gradient lives on the dock itself */}
      <div
        ref={dockRef}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-background from-65% to-transparent px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-10"
      >
        <div
          ref={composerRef}
          className={cn(
            "pointer-events-auto mx-auto w-full max-w-2xl transition-opacity duration-200",
            started && "chat-composer-dock",
          )}
          style={{
            transform: `translateY(${dockOffset}px)`,
            opacity: measured ? 1 : 0,
          }}
        >
          <ChatComposer
            ariaLabel="Message"
            autoFocus
            afterPicker={
              <Button
                aria-label="Toggle agent swarm"
                aria-pressed={swarm}
                className={cn(
                  "rounded-full text-muted-foreground transition-colors duration-150 hover:text-foreground",
                  swarm && "bg-accent/60 text-accent-foreground",
                )}
                disabled={started}
                onClick={() => setSwarm((current) => !current)}
                size="icon"
                title="Agent swarm — ephemeral specialists work together on your message"
                type="button"
                variant="ghost"
              >
                <Users aria-hidden="true" />
              </Button>
            }
            canSend={hasText && !started}
            disabled={started}
            inputDisabled={started}
            modelPicker={
              <ModelPicker
                disabled={providersLoading || started}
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
                onProvidersChanged={setProviders}
                onToolsChange={(toolsEnabled) => updateSelection({ toolsEnabled })}
                providerId={selection.providerId}
                providers={providers}
                toolsEnabled={selection.toolsEnabled}
              />
            }
            onValueChange={setValue}
            onSubmit={handleSubmit}
            onVoice={() => setVoiceOpen(true)}
            voiceDisabled={started}
            placeholder="Message Koda"
            sendLoading={providersLoading}
            textareaRef={inputRef}
            value={value}
          />
          <p
            aria-live="polite"
            className={cn(
              "mt-3 flex min-h-5 items-center justify-center gap-1.5 text-center text-xs",
              noticeIsError ? "text-destructive-foreground" : "text-muted-foreground",
            )}
            role="status"
          >
            {noticeIsError ? (
              <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
            ) : null}
            <span>
              {notice ||
                "Koda is an AI and can make mistakes. Check important information and use your own judgment."}
            </span>
          </p>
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
    </div>
  );
}