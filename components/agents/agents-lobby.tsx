"use client";
 
import { CircleAlert, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { AgentAvatar, AgentAvatarPreview } from "@/components/agent-avatar";
import { AgentStylePicker } from "@/components/agents/agent-style-picker";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { createAgent, fetchAgents } from "@/lib/agents";
import { SUGGESTED_AGENTS, type AgentSuggestion } from "@/lib/agent-presets";
import { announce, AGENTS_EMPTY, AGENTS_UPDATED } from "@/lib/app-events";
import type { Agent } from "@/lib/types";
 
/**
 * The agents lobby: the messenger's empty pane. A gathered crew (or the
 * candidates waiting to be hired), one line of intent, and the hire flow.
 * The chat list lives in the sidebar; this pane never duplicates it.
 */
 
const enterDelay = (index: number) =>
  ({ "--enter-delay": `${Math.min(index, 6) * 40}ms` }) as CSSProperties;
 
const displayFont = "[font-family:var(--font-clash-display)]";
 
export function AgentsLobby() {
  const router = useRouter();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [customError, setCustomError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyCustom, setBusyCustom] = useState(false);
  const [role, setRole] = useState("");
  const [name, setName] = useState("");
  const [focus, setFocus] = useState("");
  const [color, setColor] = useState("#8B5CF6");
  const [shape, setShape] = useState("star");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState("0.7");
  const announcedEmpty = useRef(false);
  const requestRef = useRef(0);
 
  const busy = busyId !== null || busyCustom;
 
  const applyAgents = useCallback((data: { agents: Agent[] }) => {
    setAgents(data.agents);
    setLoadError("");
    if (data.agents.length === 0) {
      if (!announcedEmpty.current) {
        announcedEmpty.current = true;
        announce(AGENTS_EMPTY);
      }
    } else {
      announcedEmpty.current = false;
    }
  }, []);
 
  const applyLoadError = useCallback((cause: unknown) => {
    setLoadError(
      cause instanceof Error ? cause.message : "Could not load agents",
    );
  }, []);
 
  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const data = await fetchAgents();
      if (request === requestRef.current) applyAgents(data);
    } catch (cause) {
      if (request === requestRef.current) applyLoadError(cause);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [applyAgents, applyLoadError]);
 
  useEffect(() => {
    let cancelled = false;
    const request = ++requestRef.current;
    fetchAgents()
      .then((data) => {
        if (!cancelled && request === requestRef.current) applyAgents(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled && request === requestRef.current) applyLoadError(cause);
      })
      .finally(() => {
        if (!cancelled && request === requestRef.current) setLoading(false);
      });
    const reload = () => void load();
    window.addEventListener(AGENTS_UPDATED, reload);
    return () => {
      cancelled = true;
      window.removeEventListener(AGENTS_UPDATED, reload);
    };
  }, [applyAgents, applyLoadError, load]);
 
  function openCreate() {
    setCustomError("");
    setColor("#8B5CF6");
    setShape("star");
    setSystemPrompt("");
    setTemperature("0.7");
    setCreateOpen(true);
  }
 
  async function hireSuggestion(suggestion: AgentSuggestion) {
    if (busy) return;
    setBusyId(suggestion.id);
    setActionError("");
    try {
      const data = await createAgent({
        role: suggestion.role,
        name: suggestion.name,
        message: suggestion.message,
        color: suggestion.color,
        shape: suggestion.shape,
      });
      announce(AGENTS_UPDATED);
      router.push(`/app/agents/${data.agent.id}`);
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not create agent",
      );
    } finally {
      setBusyId(null);
    }
  }
 
  async function createCustom(event: FormEvent) {
    event.preventDefault();
    const trimmedRole = role.trim();
    const trimmedName = name.trim();
    if (!trimmedRole || !trimmedName || busy) return;
    setBusyCustom(true);
    setCustomError("");
    try {
      const data = await createAgent({
        role: trimmedRole,
        name: trimmedName,
        message: focus.trim()
          ? `Hi, I’m ${trimmedName}. ${focus.trim()}`
          : undefined,
        color,
        shape,
        systemPrompt: systemPrompt.trim() || undefined,
        temperature: Math.min(2, Math.max(0, Number(temperature) || 0.7)),
      });
      announce(AGENTS_UPDATED);
      setCreateOpen(false);
      setRole("");
      setName("");
      setFocus("");
      setSystemPrompt("");
      setColor("#8B5CF6");
      setShape("star");
      setTemperature("0.7");
      router.push(`/app/agents/${data.agent.id}`);
    } catch (cause) {
      setCustomError(
        cause instanceof Error ? cause.message : "Could not create agent",
      );
    } finally {
      setBusyCustom(false);
    }
  }
 
  const remaining = SUGGESTED_AGENTS.filter(
    (suggestion) =>
      !agents.some(
        (agent) =>
          agent.role.trim().toLowerCase() === suggestion.role.toLowerCase(),
      ),
  );
  const crew = agents.slice(0, 5);
 
  return (
    <div className="agents-theme ag-scroll min-h-full bg-background">
      <header className="flex h-12 shrink-0 items-center gap-2 px-3">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <p className="text-[13px] font-semibold text-foreground">Agents</p>
      </header>
 
      {/* Hero: left-aligned, with the crew standing beside the headline */}
      <div className="mx-auto w-full max-w-3xl px-6 pt-8 sm:pt-16">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between sm:gap-10">
          <div className="max-w-lg">
            <h1
              className={`u-enter text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl ${displayFont}`}
              style={enterDelay(0)}
            >
              Your crew, on call.
            </h1>
            <p
              className="u-enter mt-4 text-[15px] leading-relaxed text-muted-foreground"
              style={enterDelay(1)}
            >
              {agents.length > 0
                ? "Every agent keeps a role and a thread. Pick one up from the list, or add another specialist to the crew."
                : "Pick a specialist below, or invent a role. Each one gets a name, an avatar, and a thread that stays in your workspace."}
            </p>
            <div className="u-enter mt-6" style={enterDelay(2)}>
              <Button onClick={openCreate} type="button">
                <Plus aria-hidden="true" />
                New agent
              </Button>
            </div>
          </div>
 
          <div className="order-first shrink-0 sm:order-none">
            {loading ? (
              <Skeleton className="h-14 w-56 rounded-full" />
            ) : (
              <div
                aria-hidden="true"
                className="u-enter flex -space-x-3"
                style={enterDelay(1)}
              >
                {crew.length > 0
                  ? crew.map((agent) => (
                      <span
                        className="overflow-hidden rounded-full ring-4 ring-background"
                        key={agent.id}
                      >
                        <AgentAvatar agent={agent} size={56} />
                      </span>
                    ))
                  : SUGGESTED_AGENTS.slice(0, 5).map((suggestion) => (
                      <span
                        className="overflow-hidden rounded-full ring-4 ring-background"
                        key={suggestion.id}
                      >
                        <AgentAvatarPreview
                          color={suggestion.color}
                          shape={suggestion.shape}
                          size={56}
                        />
                      </span>
                    ))}
              </div>
            )}
          </div>
        </div>
 
        {actionError ? (
          <Alert className="mt-8 w-full" variant="error">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
            <AlertAction>
              <Button
                aria-label="Dismiss error"
                onClick={() => setActionError("")}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </AlertAction>
          </Alert>
        ) : null}
 
        {loadError ? (
          <Alert className="mt-8 w-full" variant="error">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>Could not load your crew</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
            <AlertAction>
              <Button
                onClick={() => {
                  setLoading(true);
                  setLoadError("");
                  void load();
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                Try again
              </Button>
            </AlertAction>
          </Alert>
        ) : null}
      </div>
 
      {/* Roster of specialists: open rows, no card chrome */}
      {remaining.length > 0 ? (
        <section
          aria-labelledby="specialists-title"
          className="mx-auto mt-14 w-full max-w-3xl px-6 pb-16 sm:mt-20"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pb-3">
            <h2 className="text-sm font-semibold" id="specialists-title">
              Hire a specialist
            </h2>
            <p className="text-[12.5px] text-muted-foreground">
              A ready-made role with a starting brief. Rename it any time.
            </p>
          </div>
 
          {loading ? (
            <div className="divide-y border-y" role="status">
              <span className="sr-only">Loading specialists</span>
              {[0, 1, 2].map((item) => (
                <div className="flex items-center gap-4 py-4" key={item}>
                  <Skeleton className="size-11 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3.5 w-full max-w-sm" />
                  </div>
                  <Skeleton className="h-8 w-16 shrink-0" />
                </div>
              ))}
            </div>
          ) : (
            <ul className="divide-y border-y">
              {remaining.map((suggestion, index) => (
                <li
                  className="u-enter flex items-center gap-4 py-4"
                  key={suggestion.id}
                  style={enterDelay(index + 3)}
                >
                  <AgentAvatarPreview
                    color={suggestion.color}
                    shape={suggestion.shape}
                    size={44}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-baseline gap-2">
                      <span
                        className={`truncate text-[15px] font-semibold ${displayFont}`}
                      >
                        {suggestion.name}
                      </span>
                      <span className="truncate text-[12px] font-medium text-muted-foreground">
                        {suggestion.role}
                      </span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 max-w-prose text-[13px] leading-relaxed text-muted-foreground">
                      {suggestion.blurb}
                    </p>
                  </div>
                  <Button
                    aria-label={`Hire ${suggestion.name}, ${suggestion.role}`}
                    className="shrink-0"
                    disabled={busy}
                    loading={busyId === suggestion.id}
                    onClick={() => void hireSuggestion(suggestion)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <Plus aria-hidden="true" />
                    Hire
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
 
      {/* Create-agent dialog */}
      <Dialog onOpenChange={setCreateOpen} open={createOpen}>
        <DialogPopup>
          <form onSubmit={createCustom}>
            <DialogHeader>
              <DialogTitle>New agent</DialogTitle>
              <DialogDescription>
                Pick a role, a name, and an avatar. Add a prompt if you want a
                custom voice; you can tune the model and tools after it is
                created.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex max-h-[68dvh] flex-col gap-3 overflow-y-auto">
              <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
                <AgentAvatarPreview color={color} shape={shape} size={44} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {name.trim() || "New agent"}
                  </p>
                  <p className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
                    {role.trim() || "Role"}
                  </p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="agent-role">Role</FieldLabel>
                  <Input
                    autoComplete="off"
                    autoFocus
                    id="agent-role"
                    name="role"
                    onChange={(event) => setRole(event.target.value)}
                    placeholder="Data Analyst"
                    required
                    value={role}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="agent-name">Name</FieldLabel>
                  <Input
                    autoComplete="off"
                    id="agent-name"
                    name="name"
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ada"
                    required
                    value={name}
                  />
                </Field>
              </div>
              <AgentStylePicker
                color={color}
                onColorChange={setColor}
                onShapeChange={setShape}
                shape={shape}
              />
              <Field>
                <FieldLabel htmlFor="agent-focus">Focus</FieldLabel>
                <Textarea
                  className="min-h-16"
                  id="agent-focus"
                  name="focus"
                  onChange={(event) => setFocus(event.target.value)}
                  placeholder="What should this agent keep an eye on?"
                  size="sm"
                  value={focus}
                />
                <FieldDescription>
                  Optional. Becomes the agent&apos;s opening brief.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="agent-system-prompt">
                  System prompt
                </FieldLabel>
                <Textarea
                  id="agent-system-prompt"
                  onChange={(event) => setSystemPrompt(event.target.value)}
                  placeholder={`You are ${name.trim() || "this agent"}, the user's ${role.trim().toLowerCase() || "specialist"}…`}
                  rows={3}
                  value={systemPrompt}
                />
                <FieldDescription>
                  Added after Koda&apos;s base instructions. Leave empty to use
                  the workspace prompt.
                </FieldDescription>
              </Field>
              <Field className="max-w-40">
                <FieldLabel htmlFor="agent-temperature">Temperature</FieldLabel>
                <Input
                  id="agent-temperature"
                  max={2}
                  min={0}
                  onChange={(event) => setTemperature(event.target.value)}
                  step={0.1}
                  type="number"
                  value={temperature}
                />
                <FieldDescription>0 focused, 2 adventurous.</FieldDescription>
              </Field>
              {customError ? (
                <Alert variant="error">
                  <CircleAlert aria-hidden="true" />
                  <AlertTitle>Could not create the agent</AlertTitle>
                  <AlertDescription>{customError}</AlertDescription>
                </Alert>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <DialogClose
                render={<Button size="sm" type="button" variant="ghost" />}
              >
                Cancel
              </DialogClose>
              <Button
                disabled={busy || !role.trim() || !name.trim()}
                loading={busyCustom}
                size="sm"
                type="submit"
              >
                Create agent
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
 