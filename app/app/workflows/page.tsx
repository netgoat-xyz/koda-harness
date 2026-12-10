"use client";

import {
  CalendarClock,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { PageHeader, PageShell } from "@/components/page-shell";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { fetchAgents } from "@/lib/agents";
import {
  cadenceText,
  createWorkflow,
  deleteWorkflow,
  fetchWorkflows,
  nextRunText,
  runWorkflowNow,
  updateWorkflow,
} from "@/lib/workflows";
import type { Agent, Workflow, WorkflowCadence } from "@/lib/types";

const CADENCES: Array<{ label: string; value: WorkflowCadence }> = [
  { label: "Once", value: "once" },
  { label: "Hourly", value: "hourly" },
  { label: "Daily", value: "daily" },
  { label: "Weekly", value: "weekly" },
  { label: "Custom", value: "custom" },
];

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toLocalInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function stamp(iso?: string) {
  if (!iso) return "never";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "never";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

type Draft = {
  name: string;
  instructions: string;
  agentId: string;
  cadence: WorkflowCadence;
  everyMinutes: string;
  runAt: string;
};

const EMPTY_DRAFT: Draft = {
  name: "",
  instructions: "",
  agentId: "",
  cadence: "daily",
  everyMinutes: "60",
  runAt: "",
};

function blankDraft(agents: Agent[]): Draft {
  return {
    ...EMPTY_DRAFT,
    agentId: agents[0]?.id ?? "",
    runAt: toLocalInput(new Date(Date.now() + 60 * 60 * 1000)),
  };
}

function draftFrom(workflow: Workflow): Draft {
  return {
    name: workflow.name,
    instructions: workflow.instructions,
    agentId: workflow.agentId,
    cadence: workflow.cadence,
    everyMinutes: String(workflow.everyMinutes ?? 60),
    runAt: toLocalInput(new Date(workflow.nextRunAt)),
  };
}

function byNextRun(a: Workflow, b: Workflow) {
  return new Date(a.nextRunAt).getTime() - new Date(b.nextRunAt).getTime();
}

/**
 * The last ten runs as a row of thin bars. Failed runs are taller than
 * successful ones, so the pattern reads without relying on colour alone.
 */
function RunStrip({ history }: { history: Workflow["history"] }) {
  const recent = (history ?? []).slice(-10);
  if (recent.length === 0) {
    return (
      <span className="text-[11.5px] text-muted-foreground/70">
        No runs yet
      </span>
    );
  }
  const failed = recent.filter((run) => run.status !== "success").length;
  return (
    <div
      aria-label={`Last ${recent.length} runs: ${
        recent.length - failed
      } succeeded, ${failed} failed`}
      className="flex h-4 items-end gap-[3px]"
      role="img"
    >
      {recent.map((run, index) => (
        <span
          className={cn(
            "w-[3px] rounded-full",
            run.status === "success"
              ? "h-2.5 bg-success/70"
              : "h-4 bg-destructive",
          )}
          key={`${run.at}-${index}`}
          title={`${stamp(run.at)}: ${run.summary}`}
        />
      ))}
    </div>
  );
}

function SectionHeading({ title, count }: { title: string; count: number }) {
  return (
    <h2 className="flex items-baseline gap-2 border-b pb-2.5 text-[13px] font-medium">
      {title}
      <span className="font-normal tabular-nums text-muted-foreground">
        {count}
      </span>
    </h2>
  );
}

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Workflow | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load(options: { silent?: boolean } = {}) {
    if (options.silent) setRefreshing(true);
    try {
      const [workflowData, agentData] = await Promise.all([
        fetchWorkflows(),
        fetchAgents(),
      ]);
      setWorkflows(workflowData.workflows);
      setAgents(agentData.agents);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load workflows.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchWorkflows(), fetchAgents()])
      .then(([workflowData, agentData]) => {
        if (cancelled) return;
        setWorkflows(workflowData.workflows);
        setAgents(agentData.agents);
        setError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(
          cause instanceof Error ? cause.message : "Could not load workflows.",
        );
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const agentsById = useMemo(
    () => new Map(agents.map((agent) => [agent.id, agent])),
    [agents],
  );
  const scheduled = useMemo(
    () => workflows.filter((workflow) => workflow.enabled).sort(byNextRun),
    [workflows],
  );
  const paused = useMemo(
    () => workflows.filter((workflow) => !workflow.enabled),
    [workflows],
  );

  const agentItems = agents.map((agent) => ({
    label: `${agent.name} · ${agent.role}`,
    value: agent.id,
  }));

  const runAtDate = draft.runAt ? new Date(draft.runAt) : null;
  const runAtIso =
    runAtDate && Number.isFinite(runAtDate.getTime())
      ? runAtDate.toISOString()
      : "";
  const preview = runAtIso
    ? draft.cadence === "once"
      ? `Runs once on ${stamp(runAtIso)}.`
      : `${cadenceText(
          draft.cadence,
          Number(draft.everyMinutes) || 60,
        )}, starting ${stamp(runAtIso)}.`
    : "";

  function openCreate() {
    setEditing(null);
    setDraft(blankDraft(agents));
    setFormError("");
    setEditorOpen(true);
  }

  function openEdit(workflow: Workflow) {
    setEditing(workflow);
    setDraft(draftFrom(workflow));
    setFormError("");
    setEditorOpen(true);
  }

  async function save() {
    if (saving) return;
    if (!draft.name.trim()) {
      setFormError("Give the workflow a name.");
      return;
    }
    if (!draft.instructions.trim()) {
      setFormError("Describe what the agent should do.");
      return;
    }
    if (!draft.agentId) {
      setFormError("Create an agent first, then assign the workflow.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        name: draft.name.trim(),
        instructions: draft.instructions.trim(),
        agentId: draft.agentId,
        cadence: draft.cadence,
        ...(draft.cadence === "custom"
          ? { everyMinutes: Number(draft.everyMinutes) || 60 }
          : {}),
        ...(runAtIso ? { runAt: runAtIso } : {}),
      };
      if (editing) {
        await updateWorkflow(editing.id, payload);
      } else {
        await createWorkflow(payload);
      }
      setEditorOpen(false);
      toastManager.add({
        title: editing ? "Workflow updated" : "Workflow scheduled",
        description: editing
          ? "The new cadence is live."
          : "It will run as a real agent turn when due.",
        type: "success",
      });
      await load({ silent: true });
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "Could not save the workflow.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function runNow(workflow: Workflow) {
    if (runningId) return;
    setRunningId(workflow.id);
    try {
      const result = await runWorkflowNow(workflow.id);
      toastManager.add({
        title: result.ok ? "Workflow ran" : "Workflow hit a problem",
        description: result.summary.slice(0, 220),
        type: result.ok ? "success" : "error",
      });
      await load({ silent: true });
    } catch (cause) {
      toastManager.add({
        title: "Could not run the workflow",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setRunningId(null);
    }
  }

  async function toggle(workflow: Workflow) {
    try {
      await updateWorkflow(workflow.id, { enabled: !workflow.enabled });
      await load({ silent: true });
    } catch (cause) {
      toastManager.add({
        title: workflow.enabled ? "Could not pause" : "Could not resume",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteWorkflow(deleteTarget.id);
      setDeleteTarget(null);
      await load({ silent: true });
      toastManager.add({
        title: "Workflow deleted",
        description:
          "Its schedule is gone; past runs in the agent thread remain.",
        type: "success",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not delete the workflow",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  }

  function renderRow(workflow: Workflow) {
    const agent = agentsById.get(workflow.agentId);
    const isRunning = workflow.lastStatus === "running";
    const isFailing = workflow.lastStatus === "error";
    const runningNow = runningId === workflow.id;
    const result = workflow.lastError || workflow.lastSummary;
    const timeLabel = !workflow.enabled
      ? "Paused"
      : isRunning
        ? "Running now"
        : nextRunText(workflow.nextRunAt);

    return (
      <li
        className="grid gap-x-6 gap-y-3 py-5 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]"
        key={workflow.id}
      >
        {/* When: the schedule is the primary axis of this page */}
        <div className="flex items-baseline gap-2.5 sm:flex-col sm:gap-1">
          <p
            className={cn(
              "flex items-center gap-2 text-[13px] font-medium tabular-nums",
              !workflow.enabled && "text-muted-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                isRunning
                  ? "animate-pulse bg-info"
                  : workflow.enabled
                    ? "bg-success"
                    : "bg-muted-foreground/40",
              )}
            />
            <span className="first-letter:uppercase">{timeLabel}</span>
          </p>
          <p className="text-[12px] text-muted-foreground sm:pl-3.5">
            {cadenceText(workflow.cadence, workflow.everyMinutes)}
          </p>
        </div>

        {/* What: name, instructions, who, and the latest outcome */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p
              className={cn(
                "text-[15px] font-medium leading-snug",
                !workflow.enabled && "text-muted-foreground",
              )}
            >
              {workflow.name}
            </p>
            {isFailing ? (
              <Badge size="sm" variant="error">
                Needs attention
              </Badge>
            ) : null}
            {workflow.createdBy === "agent" ? (
              <span className="text-[11.5px] text-muted-foreground/80">
                Made by an agent
              </span>
            ) : null}
          </div>
          <p className="mt-1 line-clamp-2 max-w-prose text-[13px] leading-relaxed text-muted-foreground">
            {workflow.instructions}
          </p>
          <Link
            className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            href={`/app/agents/${workflow.agentId}`}
          >
            {agent ? (
              <AgentAvatar agent={agent} size={16} />
            ) : (
              <span className="size-4 rounded-full bg-muted" />
            )}
            <span className="font-medium">{workflow.agentName}</span>
          </Link>
          {result ? (
            <p
              className={cn(
                "mt-2 line-clamp-1 text-[12px] leading-relaxed",
                isFailing
                  ? "text-destructive-foreground"
                  : "text-muted-foreground/80",
              )}
            >
              Last run {stamp(workflow.lastRunAt)}: {result}
            </p>
          ) : null}
        </div>

        {/* Actions and run record */}
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-start sm:gap-3">
          <div className="flex items-center gap-0.5">
            <Button
              aria-label={`Run ${workflow.name} now`}
              className="size-8 text-muted-foreground hover:text-foreground"
              disabled={Boolean(runningId)}
              onClick={() => void runNow(workflow)}
              size="icon"
              title="Run now"
              type="button"
              variant="ghost"
            >
              {runningNow ? (
                <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Play aria-hidden="true" className="size-4" />
              )}
            </Button>
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    aria-label={`Options for ${workflow.name}`}
                    className="size-8 text-muted-foreground hover:text-foreground"
                    size="icon"
                    type="button"
                    variant="ghost"
                  />
                }
              >
                <MoreHorizontal aria-hidden="true" className="size-4" />
              </MenuTrigger>
              <MenuPopup align="end" className="w-44">
                <MenuItem onClick={() => openEdit(workflow)}>
                  <Pencil aria-hidden="true" />
                  Edit
                </MenuItem>
                <MenuItem onClick={() => void toggle(workflow)}>
                  {workflow.enabled ? (
                    <Pause aria-hidden="true" />
                  ) : (
                    <Play aria-hidden="true" />
                  )}
                  {workflow.enabled ? "Pause" : "Resume"}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  onClick={() => setDeleteTarget(workflow)}
                  variant="destructive"
                >
                  <Trash2 aria-hidden="true" />
                  Delete
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-[11.5px] tabular-nums text-muted-foreground">
              {workflow.runCount} {workflow.runCount === 1 ? "run" : "runs"}
            </span>
            <RunStrip history={workflow.history} />
          </div>
        </div>
      </li>
    );
  }

  return (
    <PageShell className="max-w-4xl">
      <PageHeader
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              aria-label="Refresh workflows"
              className="size-8 text-muted-foreground"
              disabled={refreshing}
              onClick={() => void load({ silent: true })}
              size="icon"
              type="button"
              variant="ghost"
            >
              <RefreshCw
                aria-hidden="true"
                className={cn("size-4", refreshing && "animate-spin")}
              />
            </Button>
            <Button onClick={openCreate} size="sm" type="button">
              <Plus aria-hidden="true" />
              New workflow
            </Button>
          </div>
        }
        description="Recurring work assigned to your agents. Each run is a real agent turn with tools, and lands in that agent's thread so you can see what happened."
        icon={CalendarClock}
        title="Workflows"
      />

      {error ? (
        <p
          className="mt-5 rounded-xl border border-destructive/24 bg-destructive/8 px-4 py-3 text-[13px] text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-8" role="status">
          <span className="sr-only">Loading workflows</span>
          <div className="divide-y border-y">
            {[0, 1, 2].map((item) => (
              <div
                className="grid gap-x-6 gap-y-3 py-5 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]"
                key={item}
              >
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3 w-14" />
                </div>
                <div className="flex flex-col gap-2.5">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3.5 w-full max-w-md" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-6 w-24 sm:ml-auto" />
              </div>
            ))}
          </div>
        </div>
      ) : workflows.length === 0 ? (
        <Empty className="mt-8 rounded-2xl border border-dashed py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarClock aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No workflows yet</EmptyTitle>
            <EmptyDescription>
              Schedule a recurring brief, a weekly review, or a one-off handoff.
              Agents can also create their own with the Schedules tool.
            </EmptyDescription>
          </EmptyHeader>
          <Button onClick={openCreate} size="sm" type="button" variant="outline">
            <Plus aria-hidden="true" />
            Schedule the first one
          </Button>
        </Empty>
      ) : (
        <div className="mt-8 flex flex-col gap-10">
          {scheduled.length > 0 ? (
            <section aria-label="Scheduled workflows">
              <SectionHeading count={scheduled.length} title="Scheduled" />
              <ul className="divide-y border-b">{scheduled.map(renderRow)}</ul>
            </section>
          ) : null}
          {paused.length > 0 ? (
            <section aria-label="Paused workflows">
              <SectionHeading count={paused.length} title="Paused" />
              <ul className="divide-y border-b">{paused.map(renderRow)}</ul>
            </section>
          ) : null}
        </div>
      )}

      <Dialog onOpenChange={setEditorOpen} open={editorOpen}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit workflow" : "New workflow"}
            </DialogTitle>
            <DialogDescription>
              A named instruction that runs on a cadence as the assigned agent.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <form
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <Field>
                <FieldLabel htmlFor="workflow-name">Name</FieldLabel>
                <Input
                  autoFocus
                  id="workflow-name"
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Monday inbox triage"
                  value={draft.name}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="workflow-agent">Agent</FieldLabel>
                <Select
                  items={agentItems}
                  onValueChange={(next) => {
                    const value = (next as { value?: string } | null)?.value;
                    if (value) {
                      setDraft((current) => ({ ...current, agentId: value }));
                    }
                  }}
                  value={
                    agentItems.find((item) => item.value === draft.agentId) ??
                    null
                  }
                >
                  <SelectTrigger id="workflow-agent">
                    <SelectValue placeholder="Choose an agent" />
                  </SelectTrigger>
                  <SelectPopup>
                    {agentItems.map((item) => (
                      <SelectItem key={item.value} value={item}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <FieldDescription>
                  The agent&apos;s model, instructions, skills, and tools are
                  used for every run.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="workflow-instructions">
                  What should it do?
                </FieldLabel>
                <Textarea
                  id="workflow-instructions"
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      instructions: event.target.value,
                    }))
                  }
                  placeholder="Review unread handoffs and the inbox, close anything already handled, and post a short status."
                  rows={5}
                  value={draft.instructions}
                />
              </Field>

              <div className="flex flex-col gap-4 rounded-xl border bg-muted/20 p-4">
                <Field>
                  <FieldLabel id="workflow-cadence-label">Repeats</FieldLabel>
                  <div
                    aria-labelledby="workflow-cadence-label"
                    className="inline-flex flex-wrap gap-0.5 self-start rounded-lg border bg-background p-0.5"
                    role="radiogroup"
                  >
                    {CADENCES.map((item) => {
                      const selected = draft.cadence === item.value;
                      return (
                        <button
                          aria-checked={selected}
                          className={cn(
                            "rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            selected
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                          key={item.value}
                          onClick={() =>
                            setDraft((current) => ({
                              ...current,
                              cadence: item.value,
                            }))
                          }
                          role="radio"
                          type="button"
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <div
                  className={cn(
                    "grid gap-4",
                    draft.cadence === "custom" && "sm:grid-cols-2",
                  )}
                >
                  {draft.cadence === "custom" ? (
                    <Field>
                      <FieldLabel htmlFor="workflow-minutes">
                        Every N minutes
                      </FieldLabel>
                      <Input
                        id="workflow-minutes"
                        min={15}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            everyMinutes: event.target.value,
                          }))
                        }
                        type="number"
                        value={draft.everyMinutes}
                      />
                      <FieldDescription>Minimum 15 minutes.</FieldDescription>
                    </Field>
                  ) : null}
                  <Field>
                    <FieldLabel htmlFor="workflow-run-at">
                      {draft.cadence === "once" ? "Run at" : "First run"}
                    </FieldLabel>
                    <Input
                      id="workflow-run-at"
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          runAt: event.target.value,
                        }))
                      }
                      type="datetime-local"
                      value={draft.runAt}
                    />
                  </Field>
                </div>

                {preview ? (
                  <p
                    aria-live="polite"
                    className="text-[12.5px] leading-relaxed text-muted-foreground"
                  >
                    {preview}
                  </p>
                ) : null}
              </div>

              {editing && editing.history.length ? (
                <div>
                  <p className="text-[12.5px] font-medium">Recent runs</p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {editing.history
                      .slice()
                      .reverse()
                      .slice(0, 4)
                      .map((run) => (
                        <li
                          className="flex items-start gap-2.5 text-[12px] leading-relaxed"
                          key={`${run.at}-${run.status}`}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-1.5 size-1.5 shrink-0 rounded-full",
                              run.status === "success"
                                ? "bg-success"
                                : "bg-destructive",
                            )}
                          />
                          <span className="min-w-0 flex-1 text-muted-foreground">
                            <span className="font-medium tabular-nums text-foreground/80">
                              {stamp(run.at)}
                            </span>{" "}
                            {run.summary}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              ) : null}

              {formError ? (
                <p
                  className="rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[12.5px] text-destructive-foreground"
                  role="alert"
                >
                  {formError}
                </p>
              ) : null}

              <DialogFooter>
                <Button
                  onClick={() => setEditorOpen(false)}
                  type="button"
                  variant="ghost"
                >
                  Cancel
                </Button>
                <Button loading={saving} type="submit">
                  {editing ? "Save workflow" : "Schedule workflow"}
                </Button>
              </DialogFooter>
            </form>
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The schedule stops immediately. Past runs in the agent&apos;s
              thread stay where they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              onClick={() => setDeleteTarget(null)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              loading={deleting}
              onClick={() => void confirmDelete()}
              type="button"
              variant="destructive"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </PageShell>
  );
}