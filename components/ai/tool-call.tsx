"use client";

import {
  Calculator,
  ChevronDown,
  CircleCheck,
  Clock,
  Container,
  Crown,
  Database,
  FileDiff,
  Globe,
  Lightbulb,
  ListTodo,
  MessagesSquare,
  PackageCheck,
  Plug,
  Search,
  ShieldAlert,
  SquareTerminal,
  Table as TableIcon,
  Users,
  Wrench,
} from "lucide-react";
import { memo, useState } from "react";
import { ApprovalCard } from "@/components/ai/approval-card";
import { CodeBlock } from "@/components/ai/code-block";
import { DataTable } from "@/components/ai/data-table";
import { FileDiff as FileDiffView } from "@/components/ai/file-diff";
import { SourceList } from "@/components/ai/sources";
import { TaskList } from "@/components/ai/task-list";
import { DuiFailure, DuiSkeleton, DuiSurface } from "@/components/dui/surface";
import type { DuiDocument } from "@/lib/dui/types";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type {
  ToolMemoriesResult,
  ToolMemorySavedResult,
  ToolPart,
  ToolSourcesResult,
  ToolTableResult,
  ToolTasksResult,
  ToolTask,
} from "@/lib/ai/types";
import { cn } from "@/lib/utils";

const META: Record<
  string,
  { icon: typeof Wrench; title: string; kind: string }
> = {
  get_current_time: { icon: Clock, title: "Current time", kind: "time" },
  calculate: { icon: Calculator, title: "Calculate", kind: "math" },
  search_memories: { icon: Database, title: "Search memories", kind: "memory" },
  save_memory: { icon: Lightbulb, title: "Save memory", kind: "memory" },
  fetch_url: { icon: Globe, title: "Read page", kind: "web" },
  web_search: { icon: Search, title: "Web search", kind: "sources" },
  render_table: { icon: TableIcon, title: "Data table", kind: "table" },
  render_task_list: { icon: ListTodo, title: "Plan", kind: "tasks" },
  propose_file_change: { icon: FileDiff, title: "File change", kind: "diff" },
  close_chat: { icon: ShieldAlert, title: "Risky request", kind: "guard" },
  run_code: { icon: SquareTerminal, title: "Run code", kind: "execution" },
  push_artifact: { icon: PackageCheck, title: "Push artifact", kind: "artifact-saved" },
  consult_chief_of_staff: {
    icon: Crown,
    title: "Chief of Staff",
    kind: "chief-message",
  },
  message_agent: {
    icon: MessagesSquare,
    title: "Teammate message",
    kind: "agent-message",
  },
  create_agent: { icon: Users, title: "Hire agent", kind: "agent-created" },
  swarm_member: { icon: Users, title: "Swarm member", kind: "swarm-member" },
};

function metaFor(name: string) {
  if (name.startsWith("mcp_")) {
    return { icon: Plug, title: name.slice(4).replaceAll("_", " "), kind: "mcp" };
  }
  return META[name] ?? {
    icon: Wrench,
    title: name.replaceAll("_", " "),
    kind: "tool",
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function memoryDisplay(value: unknown) {
  const memory = asRecord(value);
  const text = typeof memory.text === "string" ? memory.text : "";
  const summary =
    typeof memory.summary === "string" && memory.summary
      ? memory.summary
      : text;
  const showTitle =
    typeof memory.title === "string" && memory.title
      ? memory.title
      : summary.slice(0, 90) || "Memory";
  return {
    id: typeof memory.id === "string" ? memory.id : showTitle,
    kind: typeof memory.kind === "string" ? memory.kind : "fact",
    title: showTitle,
    summary,
    details: typeof memory.details === "string" ? memory.details : "",
    tags: Array.isArray(memory.tags) ? memory.tags.map(String).slice(0, 8) : [],
    confidence:
      typeof memory.confidence === "number" ? memory.confidence : 1,
    date: typeof memory.date === "string" ? memory.date : "",
    source: typeof memory.source === "string" ? memory.source : "",
    useCount: typeof memory.useCount === "number" ? memory.useCount : 0,
  };
}


type MemoryDisplay = ReturnType<typeof memoryDisplay>;

function MemoryCard({
  memory,
  saved = false,
}: {
  memory: MemoryDisplay;
  saved?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-background/30 px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge size="sm" variant="outline">
          {memory.kind}
        </Badge>
        {memory.tags.slice(0, 5).map((tag) => (
          <span
            className="rounded bg-muted/40 px-1 py-px font-mono text-[8.5px] text-muted-foreground"
            key={tag}
          >
            {tag}
          </span>
        ))}
        <span className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground/60">
          {Math.round(memory.confidence * 100)}%
        </span>
      </div>
      <p className="mt-1.5 text-[12px] font-medium text-foreground">
        {memory.title}
      </p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
        {memory.summary}
      </p>
      {memory.details ? (
        <details className="mt-1.5">
          <summary className="w-fit cursor-pointer list-none text-[9.5px] font-medium text-info-foreground/80 [&::-webkit-details-marker]:hidden">
            Details
          </summary>
          <p className="mt-1 max-h-32 overflow-y-auto rounded border border-border/50 bg-muted/20 p-1.5 text-[10.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {memory.details}
          </p>
        </details>
      ) : null}
      {saved ? (
        <p className="mt-1.5 flex items-center gap-1 font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground/60">
          <CircleCheck aria-hidden="true" className="size-2.5" />
          Saved to memories
        </p>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[8.5px] text-muted-foreground/50">
        <span>{memory.date}</span>
        {memory.source ? <span>source: {memory.source}</span> : null}
        {memory.useCount ? <span>recalled {memory.useCount}×</span> : null}
      </div>
    </div>
  );
}

function summaryFor(part: ToolPart) {
  const args = asRecord(part.args);
  const result = asRecord(part.result);
  switch (part.name) {
    case "calculate":
      return String(args.expression ?? "");
    case "search_memories":
      return args.query
        ? `“${String(args.query)}”`
        : "Pinned and recent memories";
    case "save_memory":
      return String(args.title ?? args.summary ?? args.text ?? "").slice(0, 120);
    case "fetch_url":
      return String(args.url ?? "");
    case "web_search":
      return args.query ? `“${String(args.query)}”` : "Web search";
    case "render_table": {
      const rows = Array.isArray(args.rows)
        ? args.rows
        : Array.isArray(result.rows)
          ? result.rows
          : [];
      const columns = Array.isArray(args.columns)
        ? args.columns
        : Array.isArray(result.columns)
          ? result.columns
          : [];
      return `${rows.length} rows · ${columns.length} columns`;
    }
    case "render_task_list": {
      const tasks = Array.isArray(args.tasks)
        ? args.tasks
        : Array.isArray(result.tasks)
          ? result.tasks
          : [];
      return `${tasks.length} tasks`;
    }
    case "propose_file_change":
      return String(args.path ?? "");
    case "run_code": {
      const language = String(args.language ?? result.language ?? "");
      const filename = String(args.filename ?? "");
      const lines = String(args.code ?? "").split("\n").length;
      return `${language}${filename ? ` · ${filename}` : ""} · ${lines} lines`;
    }
    case "push_artifact":
      return String(args.title ?? result.title ?? "");
    case "consult_chief_of_staff":
      return String(args.topic ?? result.topic ?? "");
    case "message_agent": {
      const parts = [
        String(args.to ?? result.to ?? ""),
        String(args.topic ?? result.topic ?? ""),
      ].filter(Boolean);
      return parts.join(" · ");
    }
    case "swarm_member":
      return `${String(args.name ?? result.name ?? "")} · ${String(
        args.role ?? result.role ?? "",
      )}`;
    case "get_current_time":
      return "Server date and time";
    case "close_chat": {
      const reason = String(result.reason ?? args.reason ?? "");
      const confidence =
        typeof result.confidence === "number"
          ? `${Math.round(result.confidence * 100)}%`
          : "";
      return [reason, confidence, result.closed === true ? "closed" : "warned"]
        .filter(Boolean)
        .join(" · ");
    }
    default:
      return "";
  }
}

function statusMeta(state: ToolPart["state"]) {
  switch (state) {
    case "running":
      return { dot: "bg-info motion-safe:animate-pulse", label: "running" };
    case "pending-approval":
      return { dot: "bg-warning", label: "approval" };
    case "rejected":
      return { dot: "bg-muted-foreground/50", label: "rejected" };
    case "error":
      return { dot: "bg-destructive", label: "failed" };
    case "approved":
      return { dot: "bg-success", label: "approved" };
    default:
      return { dot: "bg-success", label: "done" };
  }
}

function StatusDot({ state }: { state: ToolPart["state"] }) {
  const meta = statusMeta(state);
  return (
    <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground/70">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export const ToolCall = memo(function ToolCall({
  part,
  onDecide,
  onTasksChange,
  onUiAction,
  busyPartId,
  className,
}: {
  part: ToolPart;
  onDecide?: (part: ToolPart, decision: "approved" | "rejected") => void;
  onTasksChange?: (part: ToolPart, tasks: ToolTask[]) => void;
  onUiAction?: (prompt: string) => void;
  busyPartId?: string | null;
  className?: string;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  if (part.name === "render_ui") {
    if (part.state === "running") return <DuiSkeleton className={className} />;
    if (part.state === "error") {
      return (
        <DuiFailure
          className={className}
          message={part.error || "The interface could not be built."}
        />
      );
    }
    const result = asRecord(part.result);
    if (result.kind === "dui" && result.document) {
      return (
        <DuiSurface
          className={className}
          document={result.document as DuiDocument}
          onPrompt={onUiAction}
          warnings={Array.isArray(result.warnings) ? result.warnings.map(String) : []}
        />
      );
    }
    return null;
  }

  const meta = metaFor(part.name);
  const Icon = meta.icon;
  const result = asRecord(part.result);
  const kind = typeof result.kind === "string" ? result.kind : meta.kind;
  const summary = summaryFor(part);
  const busy = busyPartId === part.id;
  const hasDetails = Object.keys(part.args ?? {}).length > 0 || part.result !== undefined;

  const header = (
    <>
      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/70" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[12.5px] font-medium text-foreground">
            {meta.title}
          </span>
          <span className="truncate font-mono text-[10px] text-muted-foreground/60">
            {part.name}
          </span>
        </span>
        {summary ? (
          <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground/80">
            {summary}
          </span>
        ) : null}
      </span>
      <StatusDot state={part.state} />
      {hasDetails ? (
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-200",
            detailsOpen && "rotate-180",
          )}
        />
      ) : null}
    </>
  );

  return (
    <div className={cn("not-prose", className)} data-slot="tool-call">
      <div
        className={cn(
          "overflow-hidden rounded-lg border border-border/60 bg-card/60",
          part.state === "error" && "border-destructive/30",
          part.state === "pending-approval" && "border-warning/30",
        )}
      >
        {hasDetails ? (
          <button
            aria-expanded={detailsOpen}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left outline-none transition-colors hover:bg-accent/30 focus-visible:bg-accent/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => setDetailsOpen((current) => !current)}
            type="button"
          >
            {header}
          </button>
        ) : (
          <div className="flex items-center gap-2.5 px-3 py-2">{header}</div>
        )}

        {part.state === "error" ? (
          <div className="border-t border-destructive/16 bg-destructive/6 px-3 py-2 text-[11.5px] leading-relaxed text-destructive-foreground">
            {part.error || "The tool could not finish."}
          </div>
        ) : null}

        {kind === "table" && part.result ? (
          <div className="px-2 pb-2">
            <DataTable
              caption={(part.result as ToolTableResult).caption}
              columns={(part.result as ToolTableResult).columns ?? []}
              highlightFirstColumn={/compar|versus|\bvs\b/i.test(
                `${(part.result as ToolTableResult).title ?? ""} ${
                  (part.result as ToolTableResult).caption ?? ""
                }`,
              )}
              rows={(part.result as ToolTableResult).rows ?? []}
              title={(part.result as ToolTableResult).title}
            />
          </div>
        ) : null}

        {kind === "tasks" && part.result ? (
          <div className="px-2 pb-2">
            <TaskList
              busy={busy}
              onChange={
                onTasksChange
                  ? (tasks) => onTasksChange(part, tasks)
                  : undefined
              }
              tasks={(part.result as ToolTasksResult).tasks ?? []}
              title={(part.result as ToolTasksResult).title}
            />
          </div>
        ) : null}

        {kind === "diff" && part.result ? (
          <div className="flex flex-col gap-2 px-2 pb-2">
            <FileDiffView
              diff={String(result.diff ?? "")}
              path={String(result.path ?? "file")}
              summary={typeof result.summary === "string" ? result.summary : undefined}
            />
            {part.state === "pending-approval" ||
            part.state === "approved" ||
            part.state === "rejected" ? (
              <ApprovalCard
                busy={busy}
                onDecide={onDecide ? (decision) => onDecide(part, decision) : undefined}
                part={part}
              />
            ) : null}
          </div>
        ) : null}

        {kind === "memory-proposal" && part.result ? (
          <div className="px-2 pb-2">
            <ApprovalCard
              busy={busy}
              onDecide={onDecide ? (decision) => onDecide(part, decision) : undefined}
              part={part}
            />
          </div>
        ) : null}

        {kind === "sources" && part.result ? (
          <div className="flex flex-col gap-2 px-3 pb-3">
            <SourceList sources={(part.result as ToolSourcesResult).sources ?? []} />
            {typeof result.content === "string" && result.content ? (
              <PageExcerpt content={result.content} truncated={Boolean(result.truncated)} />
            ) : null}
          </div>
        ) : null}

        {kind === "memory-saved" && part.result ? (
          <div className="border-t px-3 py-2">
            <MemoryCard
              memory={memoryDisplay({
                ...(part.result as ToolMemorySavedResult),
                kind: (part.result as ToolMemorySavedResult).memoryKind,
              })}
              saved
            />
          </div>
        ) : null}

        {kind === "memories" && part.result ? (
          <div className="border-t px-3 py-2">
            {(part.result as ToolMemoriesResult).memories.length ? (
              <ul className="flex flex-col gap-2">
                {(part.result as ToolMemoriesResult).memories.map((raw, index) => {
                  const memory = memoryDisplay(raw);
                  return (
                    <li key={`${memory.id}-${index}`}>
                      <MemoryCard memory={memory} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12px] text-muted-foreground">
                No matching memories yet.
              </p>
            )}
          </div>
        ) : null}

        {kind === "math" && part.result ? (
          <div className="border-t px-3 py-2">
            <p className="font-mono text-[11px] text-muted-foreground">
              {String(result.expression ?? "")}
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-foreground">
              {String(result.formatted ?? result.value ?? "")}
            </p>
          </div>
        ) : null}

        {kind === "time" && part.result ? (
          <div className="border-t px-3 py-2">
            <p className="text-[13px] text-foreground">{String(result.local ?? "")}</p>
            <p className="font-mono text-[10px] text-muted-foreground">{String(result.iso ?? "")}</p>
          </div>
        ) : null}

        {kind === "execution" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge size="sm" variant={part.state === "error" ? "error" : "outline"}>
                {String(result.language ?? "code")}
              </Badge>
              <span className="font-mono text-[9.5px] text-muted-foreground/70">
                exit {String(result.exitCode ?? "—")}
              </span>
              {result.timedOut ? (
                <span className="font-mono text-[9.5px] text-warning-foreground">
                  timed out
                </span>
              ) : null}
              <span className="font-mono text-[9.5px] text-muted-foreground/60">
                {Math.max(1, Math.round(Number(result.durationMs ?? 0) / 100) / 10)}s
              </span>
              <span className="ml-auto flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/60">
                {result.driver === "local" ? (
                  "local fallback · no isolation"
                ) : (
                  <>
                    <Container aria-hidden="true" className="size-3" />
                    {String(result.image ?? "")}
                  </>
                )}
              </span>
            </div>
            {typeof result.stdout === "string" && result.stdout.trim() ? (
              <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-border/60 bg-muted/25 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground">
                {result.stdout}
                {result.stdoutTruncated ? "\n… (truncated)" : ""}
              </pre>
            ) : null}
            {typeof result.stderr === "string" && result.stderr.trim() ? (
              <pre className="mt-2 max-h-36 overflow-auto rounded-lg border border-destructive/20 bg-destructive/8 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-destructive-foreground">
                {result.stderr}
                {result.stderrTruncated ? "\n… (truncated)" : ""}
              </pre>
            ) : null}
            {!result.stdout && !result.stderr && part.state !== "running" ? (
              <p className="mt-1.5 font-mono text-[10.5px] text-muted-foreground">
                No output.
              </p>
            ) : null}
          </div>
        ) : null}

        {kind === "artifact-saved" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border bg-accent/50 text-foreground">
                <PackageCheck aria-hidden="true" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-foreground">
                  {String(result.title ?? "Artifact")}
                </p>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {String(result.artifactKind ?? "file")}
                  {result.bytes ? ` · ${formatBytes(Number(result.bytes))}` : ""}
                  {result.fromContainer ? " · from container" : ""}
                  {" · saved to Artifacts"}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {kind === "chief-message" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border bg-accent/50 text-amber-500">
                <Crown aria-hidden="true" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-foreground">
                  Delivered to {String(result.chiefName ?? "the Chief of Staff")}
                </p>
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {String(result.topic ?? "")}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {kind === "agent-message" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border bg-accent/50 text-foreground">
                <MessagesSquare aria-hidden="true" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-foreground">
                  {typeof result.reply === "string" && result.reply.trim()
                    ? `${String(result.to ?? "")} replied`
                    : `Delivered to ${String(result.to ?? "")}`}
                </p>
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {String(result.topic ?? "")}
                  {result.replyError ? ` · ${String(result.replyError)}` : ""}
                </p>
              </div>
            </div>
            {typeof part.args?.message === "string" &&
            part.args.message.trim() ? (
              <>
                <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                  Sent
                </p>
                <p className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-border/50 bg-muted/25 px-2.5 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-foreground [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                  {String(part.args.message)}
                </p>
              </>
            ) : null}
            {typeof result.reply === "string" && result.reply.trim() ? (
              <>
                <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                  Reply
                </p>
                <p className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-border/50 bg-muted/25 px-2.5 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-foreground [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                  {result.reply}
                </p>
              </>
            ) : null}
          </div>
        ) : null}

        {kind === "agent-created" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border bg-accent/50 text-foreground">
                <Users aria-hidden="true" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-foreground">
                  {String(result.name ?? "New agent")} joined the team
                </p>
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {String(result.role ?? "")}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {kind === "swarm-member" && part.result ? (
          <div className="border-t px-3 py-2">
            <div className="flex items-start gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border bg-muted/50 text-foreground">
                <Users aria-hidden="true" className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-[12.5px] font-medium text-foreground">
                    {String(result.name ?? "Member")}
                  </p>
                  <span className="truncate font-mono text-[9.5px] text-muted-foreground/70">
                    {String(result.role ?? "")}
                  </span>
                </div>
                {String(result.contribution ?? "").trim() ? (
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {String(result.contribution)}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {Object.keys(result).length > 0 &&
        ![
          "table",
          "tasks",
          "diff",
          "memory-proposal",
          "memory-saved",
          "sources",
          "memories",
          "math",
          "time",
          "execution",
          "artifact-saved",
          "chief-message",
          "agent-message",
          "swarm-member",
          "agent-created",
        ].includes(kind) ? (
          <div className="border-t px-3 py-2">
            <pre className="max-h-48 overflow-auto font-mono text-[11px] leading-relaxed text-muted-foreground">
              {JSON.stringify(part.result, null, 2)}
            </pre>
          </div>
        ) : null}

        {hasDetails ? (
          <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
            <CollapsiblePanel>
              <div className="flex flex-col gap-2 border-t px-2 py-2">
                <CodeBlock
                  code={JSON.stringify(part.args ?? {}, null, 2)}
                  compact
                  filename="arguments.json"
                  language="json"
                />
                {part.result !== undefined ? (
                  <CodeBlock
                    code={JSON.stringify(part.result, null, 2)}
                    compact
                    filename={`${part.name}.result.json`}
                    language="json"
                  />
                ) : null}
              </div>
            </CollapsiblePanel>
          </Collapsible>
        ) : null}
      </div>
    </div>
  );
});

function PageExcerpt({
  content,
  truncated,
}: {
  content: string;
  truncated: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <CollapsibleTrigger
        className="flex w-full items-center gap-1.5 rounded-md border bg-background/50 px-2 py-1 text-left text-[10.5px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronDown
          aria-hidden="true"
          className={cn("size-3 transition-transform", open && "rotate-180")}
        />
        <span className="flex-1">Page text</span>
        <span className="font-mono">{content.length.toLocaleString()} chars</span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <p className="mt-1.5 max-h-48 overflow-y-auto rounded-md border bg-background/50 p-2 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {content}
          {truncated ? "…" : ""}
        </p>
      </CollapsiblePanel>
    </Collapsible>
  );
}
