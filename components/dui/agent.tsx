"use client";

import {
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDashed,
  CircleDot,
  CircleX,
  Clock,
  ExternalLink,
  FileCode2,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Terminal as TerminalIcon,
  Wrench,
} from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress as ProgressBar } from "@/components/ui/progress";
import type { DuiComponentProps } from "@/components/dui/runtime";
import {
  asArray,
  asNumber,
  asRecord,
  asText,
  badgeVariant,
  clampNumber,
  displayValue,
  itemKey,
  subtleCard,
  toneDotClass,
  toneTextClass,
} from "@/components/dui/helpers";
import { safeHref } from "@/lib/dui/schema";
import { cn } from "@/lib/utils";

function statusMeta(status: string) {
  switch (status) {
    case "working":
    case "running":
      return { tone: "info", label: "Working", Icon: CircleDot };
    case "waiting":
    case "pending":
      return { tone: "warning", label: "Waiting", Icon: Clock };
    case "done":
    case "success":
    case "approved":
      return { tone: "success", label: "Done", Icon: CheckCircle2 };
    case "error":
    case "failed":
    case "rejected":
      return { tone: "danger", label: "Failed", Icon: CircleX };
    default:
      return { tone: "muted", label: "Idle", Icon: CircleDashed };
  }
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function avatarColor(value: unknown) {
  const color = asText(value, "");
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined;
}

function formatDuration(value: unknown) {
  const number = asNumber(value, 0);
  if (value === undefined || value === null || !number) return "";
  if (number < 1000) return `${Math.round(number)}ms`;
  return `${(number / 1000).toFixed(number < 10_000 ? 1 : 0)}s`;
}

/* ------------------------------ agent status ----------------------------- */

export function AgentStatus({ props }: DuiComponentProps) {
  const name = asText(props.name, "Agent");
  const status = asText(props.status, "idle");
  const meta = statusMeta(status);
  const detail = asText(props.detail, "");
  const progress = asNumber(props.progress, -1);
  const color = avatarColor(props.color);
  return (
    <div className={cn(subtleCard(), "min-w-0 px-3 py-2.5")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="grid size-7 shrink-0 place-items-center rounded-full border border-border/60 bg-muted/50 text-[9px] font-semibold text-foreground"
          style={color ? { backgroundColor: color } : undefined}
        >
          {initials(name) || <Bot aria-hidden="true" className="size-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <p className="truncate text-[12px] font-medium text-foreground">{name}</p>
            {asText(props.role, "") ? (
              <p className="truncate text-[10px] text-muted-foreground/70">
                {asText(props.role)}
              </p>
            ) : null}
          </div>
          {detail ? (
            <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-muted-foreground">
              {detail}
            </p>
          ) : null}
        </div>
        <span
          className={cn("size-1.5 shrink-0 rounded-full", toneDotClass(meta.tone))}
          title={meta.label}
        />
      </div>
      {progress >= 0 ? (
        <div className="mt-2">
          <ProgressBar
            aria-label={`${name} progress`}
            value={clampNumber(progress, 0, 100, 0)}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ----------------------------- agent activity ---------------------------- */

export function AgentActivity({ props }: DuiComponentProps) {
  const entries = asArray(props.entries);
  if (!entries.length) return null;
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-1.5 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <ul className="divide-y divide-border/40">
        {entries.slice(0, 30).map((raw, index) => {
          const item = asRecord(raw);
          const status = asText(item.status, "done");
          const meta = statusMeta(status);
          const StatusIcon = meta.Icon;
          return (
            <li
              className="flex min-w-0 items-start gap-2 py-1.5"
              key={itemKey(raw, index)}
            >
              <StatusIcon
                aria-hidden="true"
                className={cn("mt-0.5 size-3 shrink-0", toneTextClass(meta.tone))}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] leading-snug text-foreground">
                  {asText(item.agent ?? item.name, "Agent")}
                  <span className="text-muted-foreground">
                    {" "}
                    {asText(item.action ?? item.title ?? item.text, "working")}
                  </span>
                </p>
                {asText(item.detail ?? item.description, "") ? (
                  <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                    {asText(item.detail ?? item.description)}
                  </p>
                ) : null}
              </div>
              {asText(item.time ?? item.at, "") ? (
                <span className="shrink-0 font-mono text-[9px] text-muted-foreground/60">
                  {asText(item.time ?? item.at)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------- agent tree ------------------------------ */

type TreeAgent = {
  id: string;
  name: string;
  role: string;
  status: string;
  detail: string;
  color?: string;
  children: TreeAgent[];
};

function buildAgentTree(value: unknown): TreeAgent[] {
  const agents = asArray(value).slice(0, 30);
  const nodes = new Map<string, TreeAgent>();
  const parents = new Map<string, string>();
  agents.forEach((raw, index) => {
    const record = asRecord(raw);
    const id = asText(record.id ?? record.key, `agent-${index + 1}`);
    nodes.set(id, {
      id,
      name: asText(record.name ?? record.agent, `Agent ${index + 1}`),
      role: asText(record.role, ""),
      status: asText(record.status, "idle"),
      detail: asText(record.detail ?? record.description, ""),
      color: avatarColor(record.color),
      children: [],
    });
    const parent = asText(record.parent ?? record.parentId, "");
    if (parent) parents.set(id, parent);
  });
  const roots: TreeAgent[] = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(parents.get(node.id) ?? "");
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function TreeRow({ agent, depth }: { agent: TreeAgent; depth: number }) {
  const meta = statusMeta(agent.status);
  return (
    <li className="min-w-0">
      <div
        className="flex min-w-0 items-center gap-2 rounded-md py-1 transition-colors hover:bg-accent/25"
        style={{ paddingInlineStart: depth * 16 }}
      >
        {depth > 0 ? (
          <GitBranch aria-hidden="true" className="size-3 shrink-0 text-muted-foreground/40" />
        ) : null}
        <span
          className="grid size-5 shrink-0 place-items-center rounded-full border border-border/60 bg-muted/40 text-[8px] font-semibold"
          style={agent.color ? { backgroundColor: agent.color } : undefined}
        >
          {initials(agent.name) || <Bot aria-hidden="true" className="size-3" />}
        </span>
        <p className="min-w-0 truncate text-[11.5px] font-medium text-foreground">
          {agent.name}
        </p>
        {agent.role ? (
          <p className="min-w-0 truncate text-[10px] text-muted-foreground/70">
            {agent.role}
          </p>
        ) : null}
        <span className="ms-auto flex shrink-0 items-center gap-1 font-mono text-[8.5px] uppercase tracking-wider text-muted-foreground/60">
          <span className={cn("size-1.5 rounded-full", toneDotClass(meta.tone))} />
          {agent.status}
        </span>
      </div>
      {agent.detail ? (
        <p
          className="text-[10px] leading-relaxed text-muted-foreground/70"
          style={{ paddingInlineStart: depth * 16 + 28 }}
        >
          {agent.detail}
        </p>
      ) : null}
      {agent.children.length ? (
        <ul>
          {agent.children.map((child) => (
            <TreeRow agent={child} depth={depth + 1} key={child.id} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function AgentTree({ props }: DuiComponentProps) {
  const roots = useMemo(() => buildAgentTree(props.agents), [props.agents]);
  if (!roots.length) return null;
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-1.5 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <ul className="flex flex-col">
        {roots.map((agent) => (
          <TreeRow agent={agent} depth={0} key={agent.id} />
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ task progress ---------------------------- */

function taskStatus(value: string) {
  return value === "done" || value === "success"
    ? "done"
    : value === "doing" || value === "active" || value === "running"
      ? "active"
      : "pending";
}

export function TaskProgress({ props }: DuiComponentProps) {
  const tasks = asArray(props.tasks);
  if (!tasks.length) return null;
  const complete = tasks.filter((raw) =>
    ["done", "success"].includes(asText(asRecord(raw).status, "")),
  ).length;
  const percent =
    props.value !== undefined
      ? clampNumber(props.value, 0, 100, 0)
      : Math.round((complete / tasks.length) * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
          {asText(props.title, "Plan")}
        </p>
        <p className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
          {complete}/{tasks.length}
          {props.showPercent ? ` · ${percent}%` : ""}
        </p>
      </div>
      <div className="mt-1.5">
        <ProgressBar aria-label="Task progress" value={percent} />
      </div>
      <ul className="mt-1.5 flex flex-col">
        {tasks.slice(0, 30).map((raw, index) => {
          const task = asRecord(raw);
          const status = taskStatus(asText(task.status, "pending"));
          return (
            <li
              className="flex items-start gap-2 rounded-md px-0.5 py-1"
              key={itemKey(raw, index)}
            >
              {status === "done" ? (
                <Check
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-success-foreground"
                />
              ) : status === "active" ? (
                <CircleDot
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-info-foreground"
                />
              ) : (
                <Circle
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/40"
                />
              )}
              <span
                className={cn(
                  "min-w-0 flex-1 text-[12px] leading-relaxed",
                  status === "done" && "text-muted-foreground line-through decoration-border",
                  status === "active" && "text-foreground",
                  status === "pending" && "text-foreground/90",
                )}
              >
                {asText(task.title ?? task.label ?? task.text, `Task ${index + 1}`)}
              </span>
              {asText(task.owner ?? task.agent, "") ? (
                <span className="shrink-0 font-mono text-[8.5px] text-muted-foreground/60">
                  {asText(task.owner ?? task.agent)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* --------------------------- execution timeline -------------------------- */

export function ExecutionTimeline({ props }: DuiComponentProps) {
  const items = asArray(props.items);
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-1.5 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <ol className="flex flex-col">
        {items.slice(0, 30).map((raw, index) => {
          const item = asRecord(raw);
          const meta = statusMeta(asText(item.status, "pending"));
          const StatusIcon = meta.Icon;
          return (
            <li className="flex gap-2.5" key={itemKey(raw, index)}>
              <span className="flex w-4 shrink-0 flex-col items-center">
                <StatusIcon
                  aria-hidden="true"
                  className={cn("mt-0.5 size-3.5", toneTextClass(meta.tone))}
                />
                {index < items.length - 1 ? (
                  <span className="mt-1 w-px flex-1 bg-border/60" />
                ) : null}
              </span>
              <div className="min-w-0 flex-1 pb-3 last:pb-0">
                <div className="flex min-w-0 items-baseline gap-2">
                  <p className="min-w-0 flex-1 text-[12px] font-medium leading-snug text-foreground">
                    {asText(item.title ?? item.label, `Step ${index + 1}`)}
                  </p>
                  {formatDuration(item.durationMs ?? item.duration) ? (
                    <span className="shrink-0 font-mono text-[9px] text-muted-foreground/60">
                      {formatDuration(item.durationMs ?? item.duration)}
                    </span>
                  ) : null}
                </div>
                {asText(item.detail ?? item.description, "") ? (
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                    {asText(item.detail ?? item.description)}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* -------------------------------- tool call ------------------------------ */

export function ToolCallView({ props }: DuiComponentProps) {
  const status = asText(props.status, "success");
  const meta = statusMeta(status);
  const name = asText(props.name, "tool");
  const summary = asText(props.summary, "");
  const args = props.args;
  const result = props.result;
  return (
    <div className={cn(subtleCard(), "min-w-0 px-3 py-2")}>
      <div className="flex min-w-0 items-center gap-2">
        <Wrench aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-foreground">
          {name}
        </p>
        {formatDuration(props.duration) ? (
          <span className="shrink-0 font-mono text-[9px] text-muted-foreground/60">
            {formatDuration(props.duration)}
          </span>
        ) : null}
        <span
          className={cn("size-1.5 shrink-0 rounded-full", toneDotClass(meta.tone))}
          title={meta.label}
        />
      </div>
      {summary ? (
        <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
          {summary}
        </p>
      ) : null}
      {args !== undefined || result !== undefined ? (
        <details className="group mt-1.5">
          <summary className="w-fit cursor-pointer list-none text-[10px] text-muted-foreground/70 transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
            Details
          </summary>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {args !== undefined ? (
              <pre className="max-h-40 overflow-auto rounded-md border border-border/50 bg-code px-2 py-1.5 font-mono text-[10px] leading-relaxed text-code-foreground">
                {JSON.stringify(args, null, 2)}
              </pre>
            ) : null}
            {result !== undefined ? (
              <pre className="max-h-52 overflow-auto rounded-md border border-border/50 bg-code px-2 py-1.5 font-mono text-[10px] leading-relaxed text-code-foreground">
                {JSON.stringify(result, null, 2)}
              </pre>
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}

/* ------------------------------- approval -------------------------------- */

function riskMeta(risk: string) {
  if (risk === "high") return { tone: "danger", label: "High risk", Icon: ShieldX };
  if (risk === "low") return { tone: "success", label: "Low risk", Icon: ShieldCheck };
  return { tone: "warning", label: "Medium risk", Icon: ShieldAlert };
}

export function ApprovalRequest({ props, node, runtime }: DuiComponentProps) {
  const status = asText(props.status, "pending");
  const risk = riskMeta(asText(props.risk, "medium"));
  const approveId = asText(props.approve, "");
  const rejectId = asText(props.reject, "");
  const detailValue = props.details;
  const detailEntries: Array<[string, unknown]> = Array.isArray(detailValue)
    ? detailValue
        .map((item, index) => {
          if (Array.isArray(item)) {
            return [displayValue(item[0]), item[1]] as [string, unknown];
          }
          const record = asRecord(item);
          const label = asText(record.label ?? record.key ?? record.name, "");
          return label
            ? ([label, record.value] as [string, unknown])
            : ([`Field ${index + 1}`, item] as [string, unknown]);
        })
        .slice(0, 10)
    : Object.entries(asRecord(detailValue)).slice(0, 10);
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-warning/25 bg-warning/[0.03]">
      <div className="flex min-w-0 items-start gap-2.5 px-3 py-2.5">
        <risk.Icon
          aria-hidden="true"
          className={cn("mt-0.5 size-4 shrink-0", toneTextClass(risk.tone))}
        />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold text-foreground">
            {asText(props.title, "Approve this action?")}
          </p>
          {asText(props.description, "") ? (
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              {asText(props.description)}
            </p>
          ) : null}
        </div>
        <Badge size="sm" variant={badgeVariant(risk.tone)}>
          {risk.label}
        </Badge>
      </div>
      {typeof detailValue === "string" && detailValue ? (
        <p className="border-t border-warning/15 px-3 py-2 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {detailValue}
        </p>
      ) : detailEntries.length ? (
        <dl className="border-t border-warning/15 px-3 py-2">
          {detailEntries.map(([key, value], index) => (
            <div className="flex items-baseline gap-3 py-0.5" key={`${key}-${index}`}>
              <dt className="min-w-0 flex-1 truncate font-mono text-[9px] uppercase tracking-wider text-muted-foreground/60">
                {key}
              </dt>
              <dd className="min-w-0 max-w-[65%] truncate text-right text-[11px] text-foreground">
                {displayValue(value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-warning/15 px-3 py-2">
        {status === "pending" ? (
          <>
            {approveId ? (
              <Button
                className="active:scale-[0.97] transition-[scale] duration-150"
                disabled={runtime.disabled}
                onClick={() => runtime.dispatch(approveId, undefined, undefined, node.id)}
                size="sm"
                type="button"
              >
                <Check aria-hidden="true" />
                {runtime.actions[approveId]?.label ?? "Approve"}
              </Button>
            ) : null}
            {rejectId ? (
              <Button
                disabled={runtime.disabled}
                onClick={() => runtime.dispatch(rejectId, undefined, undefined, node.id)}
                size="sm"
                type="button"
                variant="outline"
              >
                {runtime.actions[rejectId]?.label ?? "Reject"}
              </Button>
            ) : null}
          </>
        ) : (
          <Badge size="sm" variant={status === "approved" ? "success" : "error"}>
            {status === "approved" ? "Approved" : "Rejected"}
          </Badge>
        )}
        {asText(props.note, "") ? (
          <p className="min-w-0 flex-1 text-[10px] text-muted-foreground/70">
            {asText(props.note)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------- terminal ------------------------------- */

export function TerminalView({ props }: DuiComponentProps) {
  const lines = asArray(props.lines).map((line) => displayValue(line));
  const status = statusMeta(asText(props.status, "idle"));
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-code">
      <div className="flex items-center gap-2 border-b border-border/40 px-3 py-1.5">
        <TerminalIcon aria-hidden="true" className="size-3 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted-foreground">
          {asText(props.title, "Terminal")}
          {asText(props.cwd, "") ? (
            <span className="text-muted-foreground/50"> · {asText(props.cwd)}</span>
          ) : null}
        </p>
        <span className={cn("size-1.5 rounded-full", toneDotClass(status.tone))} />
      </div>
      <pre className="max-h-72 overflow-auto px-3 py-2 font-mono text-[11px] leading-[1.65] text-code-foreground">
        {asText(props.prompt, "") ? (
          <span className="text-success-foreground">$ {asText(props.prompt)}\n</span>
        ) : null}
        {lines.join("\n")}
      </pre>
    </div>
  );
}

/* ---------------------------- artifact preview --------------------------- */

export function ArtifactPreview({ props }: DuiComponentProps) {
  const name = asText(props.name, "Artifact");
  const href = safeHref(props.url);
  const preview = asText(props.preview, "");
  return (
    <div className={cn(subtleCard(), "min-w-0 px-3 py-2.5")}>
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground">
          <FileCode2 aria-hidden="true" className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-foreground">{name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[9px] text-muted-foreground/70">
            {asText(props.kind, "") ? <span>{asText(props.kind)}</span> : null}
            {asText(props.language, "") ? <span>{asText(props.language)}</span> : null}
            {asText(props.size, "") ? <span>{asText(props.size)}</span> : null}
          </div>
          {asText(props.description, "") ? (
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
              {asText(props.description)}
            </p>
          ) : null}
        </div>
        {href ? (
          <Button
            aria-label={`Open ${name}`}
            className="size-7 shrink-0 text-muted-foreground"
            render={<a href={href} rel="noreferrer noopener" target="_blank" />}
            size="icon-xs"
            variant="ghost"
          >
            <ExternalLink aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {preview ? (
        <details className="group mt-2">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-[10px] text-muted-foreground/70 transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden="true"
              className="size-3 transition-transform group-open:rotate-90"
            />
            Preview
          </summary>
          <pre className="mt-1.5 max-h-64 overflow-auto rounded-md border border-border/50 bg-code px-2.5 py-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap text-code-foreground">
            {preview.slice(0, 20_000)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

/* ----------------------------- thinking summary -------------------------- */

export function ThinkingSummary({ props }: DuiComponentProps) {
  const duration = formatDuration(props.durationMs);
  const steps = asArray(props.steps).map((step) => displayValue(step));
  const open = props.collapsed === false;
  return (
    <details className="group min-w-0" open={open}>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-3 transition-transform duration-150 group-open:rotate-90"
        />
        <span className="font-medium">
          {asText(props.title, "Thought")}
          {duration ? ` for ${duration}` : ""}
        </span>
      </summary>
      <div className="mt-1.5 border-s border-border/60 ps-3">
        <p className="whitespace-pre-wrap text-[11.5px] leading-relaxed text-muted-foreground">
          {asText(props.text, "")}
        </p>
        {steps.length ? (
          <ul className="mt-1.5 flex list-disc flex-col gap-1 ps-4 text-[10.5px] leading-relaxed text-muted-foreground/80 marker:text-muted-foreground/40">
            {steps.map((step, index) => (
              <li key={`${step}-${index}`}>{step}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
