"use client";

import {
  Check,
  ChevronRight,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageShell } from "@/components/page-shell";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { fetchAgents } from "@/lib/agents";
import { announce, NOTIFICATIONS_UPDATED } from "@/lib/app-events";
import {
  addMemory,
  fetchMemories,
  refreshMemories,
  removeMemory,
  updateMemory,
  type Memory,
} from "@/lib/memories";
import { MEMORY_KIND_LABEL, type MemoryScope } from "@/lib/memory-types";
import type { Agent } from "@/lib/types";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const STORE_COPY: Record<
  MemoryScope,
  { title: string; description: string; placeholder: string }
> = {
  global: {
    title: "Global",
    description:
      "Shared with every chat and agent: preferences, workspace facts, decisions, and people.",
    placeholder:
      "Write something the whole workspace should remember, like a preference, decision or project fact.",
  },
  single: {
    title: "Single",
    description:
      "Private to one agent: role-specific procedures, domain notes, and context only that specialist needs.",
    placeholder:
      "Write something this agent should keep to itself, like a workflow quirk or role-specific procedure.",
  },
};

function formatDate(date: string) {
  const [year, month, day] = date.split("-");
  const index = Number(month) - 1;
  if (!year || !day || !MONTHS[index]) return date;
  return `${MONTHS[index]} ${Number(day)}`;
}

export default function MemoriesPage() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [store, setStore] = useState<MemoryScope>("global");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchMemories(),
      fetchAgents().catch(() => ({ agents: [] as Agent[] })),
    ])
      .then(([memoryData, agentData]) => {
        if (cancelled) return;
        setMemories(memoryData.memories);
        setAgents(agentData.agents);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : "Could not load memories",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const globalCount = useMemo(
    () => memories.filter((memory) => memory.scope === "global").length,
    [memories],
  );
  const singleCount = useMemo(
    () =>
      memories.filter(
        (memory) =>
          memory.scope === "single" &&
          (ownerFilter === "all" || memory.ownerId === ownerFilter),
      ).length,
    [memories, ownerFilter],
  );

  const visibleMemories = useMemo(
    () =>
      memories.filter((memory) =>
        store === "global"
          ? memory.scope === "global"
          : memory.scope === "single" &&
            (ownerFilter === "all" || memory.ownerId === ownerFilter),
      ),
    [memories, ownerFilter, store],
  );

  const ownerItems = useMemo(
    () => [
      { value: "all", label: "All agents" },
      ...agents.map((agent) => ({ value: agent.id, label: agent.name })),
    ],
    [agents],
  );

  const selectedAgent =
    ownerFilter === "all"
      ? null
      : (agents.find((agent) => agent.id === ownerFilter) ?? null);
  const refreshAgentId =
    store === "single" && ownerFilter !== "all" ? ownerFilter : undefined;

  async function submitDraft() {
    if (!draft.trim() || busy) return;
    if (store === "single" && ownerFilter === "all") {
      setError("Choose an agent before saving a single memory.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await addMemory({
        text: draft,
        scope: store,
        ...(store === "single" ? { ownerId: ownerFilter } : {}),
      });
      setMemories(data.memories);
      setDraft("");
      announce(NOTIFICATIONS_UPDATED);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save memory",
      );
    } finally {
      setBusy(false);
    }
  }

  function startEditing(id: string, text: string) {
    setEditingId(id);
    setEditDraft(text);
  }

  async function saveEdit() {
    if (!editingId || !editDraft.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await updateMemory(editingId, editDraft);
      setMemories(data.memories);
      setEditingId(null);
      setEditDraft("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update memory",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteMemory(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await removeMemory(id);
      setMemories(data.memories);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete memory",
      );
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (refreshing) return;
    if (store === "single" && ownerFilter === "all") {
      setError("Pick an agent to refresh its single memories.");
      return;
    }
    setRefreshing(true);
    setError("");
    setRefreshNote("");
    try {
      const result = await refreshMemories(
        refreshAgentId ? { agentId: refreshAgentId } : {},
      );
      if (!result.ok) throw new Error(result.error ?? "Refresh failed.");
      setRefreshNote(
        `${result.summary} · ${result.added} added, ${result.updated} updated, ${result.merged} merged, ${result.skipped} skipped.`,
      );
      const data = await fetchMemories();
      setMemories(data.memories);
      announce(NOTIFICATIONS_UPDATED);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not refresh memories",
      );
    } finally {
      setRefreshing(false);
    }
  }

  const copy = STORE_COPY[store];

  return (
    <PageShell className="max-w-4xl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Memories and notes
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Facts, preferences and decisions Koda keeps. Global memories are
            shared with every chat and agent; single memories stay with one
            agent.
            {!loading && memories.length
              ? ` ${memories.length} saved so far.`
              : ""}
          </p>
        </div>
        <Button
          disabled={refreshing || (store === "single" && ownerFilter === "all")}
          onClick={() => void refresh()}
          size="sm"
          type="button"
          variant="outline"
        >
          <RefreshCw
            aria-hidden="true"
            className={refreshing ? "animate-spin" : undefined}
          />
          {refreshing ? "Refreshing…" : "Refresh from chats"}
        </Button>
      </header>

      {error ? (
        <p
          className="mt-5 rounded-xl border border-destructive/24 bg-destructive/8 px-4 py-3 text-[13px] text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {refreshNote ? (
        <p className="mt-5 rounded-xl border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          {refreshNote}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          onValueChange={(value) => setStore(value as MemoryScope)}
          value={store}
        >
          <TabsList>
            <TabsTab value="global">
              Global
              <span className="ms-1.5 rounded-full bg-muted-foreground/12 px-1.5 py-px text-[9.5px] font-semibold tabular-nums">
                {globalCount}
              </span>
            </TabsTab>
            <TabsTab value="single">
              Single
              <span className="ms-1.5 rounded-full bg-muted-foreground/12 px-1.5 py-px text-[9.5px] font-semibold tabular-nums">
                {singleCount}
              </span>
            </TabsTab>
          </TabsList>
        </Tabs>

        {store === "single" ? (
          <Select
            items={ownerItems}
            onValueChange={(next) => {
              const value = (next as { value?: string } | null)?.value;
              setOwnerFilter(value ?? "all");
            }}
            value={
              ownerItems.find((item) => item.value === ownerFilter) ?? null
            }
          >
            <SelectTrigger aria-label="Filter by agent" size="sm">
              <SelectValue placeholder="All agents" />
            </SelectTrigger>
            <SelectPopup>
              {ownerItems.map((item) => (
                <SelectItem key={item.value} value={item}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        {copy.description}
        {store === "single" && selectedAgent
          ? ` Showing ${selectedAgent.name}'s store.`
          : ""}
      </p>

      <form
        className="mt-6 rounded-xl border bg-card p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submitDraft();
        }}
      >
        <Textarea
          aria-label={`New ${copy.title.toLowerCase()} memory`}
          className="border-0 bg-transparent shadow-none before:hidden"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              void submitDraft();
            }
          }}
          placeholder={copy.placeholder}
          size="sm"
          value={draft}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-xs text-muted-foreground">
            {store === "single"
              ? ownerFilter === "all"
                ? "Choose an agent above to save a single memory."
                : `Saves to ${selectedAgent?.name ?? "this agent"} only.`
              : "Saves to the global store every chat and agent can recall."}{" "}
            Press ⌘↵ to save.
          </p>
          <Button disabled={busy || !draft.trim()} size="sm" type="submit">
            <Plus aria-hidden="true" />
            Save memory
          </Button>
        </div>
      </form>

      {loading ? (
        <div
          aria-label="Loading memories"
          className="mt-8 divide-y border-y"
          role="status"
        >
          {[0, 1, 2].map((item) => (
            <div className="flex flex-col gap-2.5 py-6" key={item}>
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-full max-w-lg" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      ) : visibleMemories.length === 0 ? (
        <Empty className="mt-8 rounded-2xl border border-dashed py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <NotebookPen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              No {copy.title.toLowerCase()} memories yet
            </EmptyTitle>
            <EmptyDescription>
              {store === "single"
                ? "Add one above, let the agent save one from chat, or refresh from recent conversations."
                : "Add a preference above and every chat and agent will keep it in mind."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul aria-label="Saved memories" className="mt-8 divide-y border-y">
          {visibleMemories.map((memory) => (
            <li className="py-6" key={memory.id}>
              {editingId === memory.id ? (
                <div className="rounded-xl border bg-card p-3">
                  <Textarea
                    aria-label={`Edit ${memory.title}`}
                    autoFocus
                    className="border-0 bg-transparent shadow-none before:hidden"
                    onChange={(event) => setEditDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        (event.metaKey || event.ctrlKey) &&
                        event.key === "Enter"
                      ) {
                        event.preventDefault();
                        void saveEdit();
                      }
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    size="sm"
                    value={editDraft}
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <Button
                      onClick={() => setEditingId(null)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <X aria-hidden="true" />
                      Cancel
                    </Button>
                    <Button
                      disabled={busy || !editDraft.trim()}
                      onClick={() => void saveEdit()}
                      size="sm"
                      type="button"
                    >
                      <Check aria-hidden="true" />
                      Save
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] font-semibold leading-snug tracking-tight">
                      {memory.title}
                    </h2>
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
                      {memory.summary}
                    </p>

                    {memory.details ? (
                      <details className="group mt-3">
                        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-xs font-medium text-info-foreground outline-none transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                          <ChevronRight
                            aria-hidden="true"
                            className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
                          />
                          Show details
                        </summary>
                        <p className="mt-2 max-w-prose whitespace-pre-wrap border-l-2 pl-3 text-[13px] leading-relaxed text-muted-foreground">
                          {memory.details}
                        </p>
                      </details>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                      <Badge size="sm" variant="outline">
                        {MEMORY_KIND_LABEL[memory.kind]}
                      </Badge>
                      <Badge
                        size="sm"
                        variant={memory.scope === "single" ? "secondary" : "outline"}
                      >
                        {memory.scope === "single"
                          ? `Single · ${memory.ownerName ?? "agent"}`
                          : "Global"}
                      </Badge>
                      {memory.tags.map((tag) => (
                        <span
                          className="rounded-md bg-muted px-1.5 py-0.5"
                          key={tag}
                        >
                          {tag}
                        </span>
                      ))}
                      <span>{formatDate(memory.date)}</span>
                      <span>
                        {Math.round(memory.confidence * 100)}% confident
                      </span>
                      {memory.useCount ? (
                        <span>
                          Recalled {memory.useCount}{" "}
                          {memory.useCount === 1 ? "time" : "times"}
                        </span>
                      ) : null}
                      {memory.source ? (
                        <span className="max-w-full truncate">
                          From {memory.source}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      aria-label={`Edit ${memory.title}`}
                      disabled={busy}
                      onClick={() => startEditing(memory.id, memory.summary)}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      aria-label={`Delete ${memory.title}`}
                      disabled={busy}
                      onClick={() => void deleteMemory(memory.id)}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
