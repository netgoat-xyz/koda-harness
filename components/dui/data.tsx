"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  CircleDashed,
  CircleX,
  Copy,
  Search,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { CodeBlock } from "@/components/ai/code-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress as ProgressBar } from "@/components/ui/progress";
import type { DuiComponentProps } from "@/components/dui/runtime";
import {
  asArray,
  asBool,
  asNumber,
  asRecord,
  asText,
  asTone,
  badgeVariant,
  clampNumber,
  displayValue,
  itemKey,
  toneDotClass,
  toneTextClass,
} from "@/components/dui/helpers";
import { cn } from "@/lib/utils";

/* --------------------------------- stat ---------------------------------- */

function StatContent({
  label,
  value,
  delta,
  trend,
  hint,
  tone,
}: {
  label: string;
  value: string;
  delta?: string;
  trend?: string;
  hint?: string;
  tone?: string;
}) {
  const toneClass = asTone(tone);
  return (
    <div className="min-w-0">
      <p className="truncate font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/70">
        {label}
      </p>
      <p
        className={cn(
          "mt-1.5 text-[21px] font-semibold leading-none tracking-tight tabular-nums",
          tone === "neutral" || !tone ? "text-foreground" : toneTextClass(toneClass),
        )}
      >
        {value}
      </p>
      {delta ? (
        <p
          className={cn(
            "mt-1.5 flex items-center gap-1 text-[10.5px]",
            trend === "up" && "text-success-foreground",
            trend === "down" && "text-destructive-foreground",
            (!trend || trend === "flat") && "text-muted-foreground",
          )}
        >
          <span aria-hidden="true">
            {trend === "up" ? "↑" : trend === "down" ? "↓" : "→"}
          </span>
          {delta}
        </p>
      ) : null}
      {hint ? (
        <p className="mt-1 truncate text-[10px] text-muted-foreground/60">{hint}</p>
      ) : null}
    </div>
  );
}

export function Stat({ props }: DuiComponentProps) {
  return (
    <StatContent
      delta={asText(props.delta, "") || undefined}
      hint={asText(props.hint, "") || undefined}
      label={asText(props.label, "Value")}
      tone={asText(props.tone, "neutral")}
      trend={asText(props.trend, "") || undefined}
      value={displayValue(props.value)}
    />
  );
}

const STAT_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-6",
};

export function StatGroup({ props }: DuiComponentProps) {
  const items = asArray(props.items);
  if (!items.length) return null;
  const requested = Math.round(clampNumber(props.columns, 1, 6, items.length));
  const cols = Math.min(requested, 6);
  if (items.length === 1) {
    const item = asRecord(items[0]);
    return (
      <StatContent
        delta={asText(item.delta, "") || undefined}
        hint={asText(item.hint, "") || undefined}
        label={asText(item.label ?? item.name, "Value")}
        tone={asText(item.tone, "neutral")}
        trend={asText(item.trend, "") || undefined}
        value={displayValue(item.value)}
      />
    );
  }
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-2 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <div className="overflow-hidden rounded-xl border border-border/60 bg-border/40">
        <div className={cn("grid gap-px", STAT_COLS[cols] ?? STAT_COLS[2])}>
          {items.slice(0, 8).map((raw, index) => {
            const item = asRecord(raw);
            return (
              <div className="min-w-0 bg-card/70 px-3 py-2.5" key={itemKey(raw, index)}>
                <StatContent
                  delta={asText(item.delta, "") || undefined}
                  hint={asText(item.hint, "") || undefined}
                  label={asText(item.label ?? item.name, "Value")}
                  tone={asText(item.tone, "neutral")}
                  trend={asText(item.trend, "") || undefined}
                  value={displayValue(item.value)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- data table ------------------------------ */

type Column = { key: string; label: string; align: "left" | "right" | "center" };

function normalizeColumns(value: unknown): Column[] {
  return asArray(value)
    .slice(0, 10)
    .map((raw, index) => {
      if (typeof raw === "string") {
        return {
          key: String(index),
          label: raw,
          align: "left" as const,
        };
      }
      const record = asRecord(raw);
      const key = asText(record.key ?? record.id ?? record.name, String(index));
      const align =
        record.align === "right" || record.align === "center"
          ? record.align
          : "left";
      return {
        key,
        label: asText(record.label ?? record.title ?? record.name ?? record.key, key),
        align,
      };
    });
}

type Row = { id: string; values: string[]; numeric: boolean[] };

function normalizeRows(value: unknown, columns: Column[]): Row[] {
  return asArray(value)
    .slice(0, 80)
    .map((raw, index) => {
      let cells: unknown[];
      if (Array.isArray(raw)) cells = raw;
      else if (raw && typeof raw === "object") {
        const record = raw as Record<string, unknown>;
        if (Array.isArray(record.cells)) {
          cells = record.cells;
        } else if (Array.isArray(record.row)) {
          cells = record.row;
        } else {
          cells = columns.map(
            (column) =>
              record[column.key] ??
              record[column.label] ??
              record[column.label.toLowerCase()],
          );
        }
      } else {
        cells = [raw];
      }
      const values = columns.map((_, cellIndex) => displayValue(cells[cellIndex]));
      return {
        id: `row-${index}`,
        values,
        numeric: values.map(
          (cell) => cell.trim() !== "" && Number.isFinite(Number(cell.replace(/[$,%\s]/g, ""))),
        ),
      };
    })
    .filter((row) => row.values.some(Boolean));
}

export function DataTable({ props }: DuiComponentProps) {
  const columns = useMemo(() => normalizeColumns(props.columns), [props.columns]);
  const rows = useMemo(() => normalizeRows(props.rows, columns), [props.rows, columns]);
  const [sort, setSort] = useState<{ index: number; direction: "asc" | "desc" } | null>(
    null,
  );
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  const sorted = useMemo(() => {
    let next = rows;
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      next = next.filter((row) =>
        row.values.some((cell) => cell.toLowerCase().includes(needle)),
      );
    }
    if (sort) {
      next = [...next].sort((left, right) => {
        const a = left.values[sort.index] ?? "";
        const b = right.values[sort.index] ?? "";
        const numeric =
          left.numeric[sort.index] && right.numeric[sort.index];
        const compared = numeric
          ? Number(a.replace(/[$,%\s]/g, "")) - Number(b.replace(/[$,%\s]/g, ""))
          : a.localeCompare(b, undefined, { numeric: true });
        return sort.direction === "asc" ? compared : -compared;
      });
    }
    return next;
  }, [rows, query, sort]);

  if (!columns.length || !rows.length) return null;
  const title = asText(props.title, "");
  const caption = asText(props.caption, "");
  const compact = asBool(props.compact);
  const showFilter = asBool(props.filter);

  async function copy() {
    try {
      const tsv = [columns.map((column) => column.label), ...rows.map((row) => row.values)]
        .map((row) => row.join("\t"))
        .join("\n");
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be unavailable in insecure contexts.
    }
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/25">
      {title || showFilter ? (
        <div className="flex items-center gap-2 border-b border-border/50 px-3 py-2">
          {title ? (
            <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-foreground">
              {title}
            </p>
          ) : (
            <span className="flex-1" />
          )}
          {showFilter ? (
            <label className="relative block w-36 sm:w-48">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 start-2 my-auto size-3.5 text-muted-foreground"
              />
              <Input
                aria-label="Filter rows"
                className="ps-7 text-[11.5px]"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter"
                size="sm"
                value={query}
              />
            </label>
          ) : null}
          <Button
            aria-label={copied ? "Copied" : "Copy table"}
            className="size-7 shrink-0 text-muted-foreground"
            onClick={copy}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </Button>
        </div>
      ) : null}
      <div className="max-h-80 overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-1 bg-card/95 backdrop-blur">
            <tr className="border-b border-border/50">
              {columns.map((column, index) => {
                const active = sort?.index === index;
                return (
                  <th
                    aria-sort={
                      active
                        ? sort.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                    className={cn(
                      "whitespace-nowrap px-3 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70",
                      compact ? "py-1.5" : "py-2",
                      column.align === "right" && "text-right",
                      column.align === "center" && "text-center",
                    )}
                    key={`${column.key}-${index}`}
                    scope="col"
                  >
                    <button
                      className={cn(
                        "inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground",
                        active && "text-foreground",
                        column.align === "right" && "flex-row-reverse",
                      )}
                      onClick={() =>
                        setSort((current) => {
                          if (!current || current.index !== index) {
                            return { index, direction: "asc" };
                          }
                          return current.direction === "asc"
                            ? { index, direction: "desc" }
                            : null;
                        })
                      }
                      type="button"
                    >
                      {column.label}
                      {active ? (
                        sort.direction === "asc" ? (
                          <ArrowUp aria-hidden="true" className="size-2.5" />
                        ) : (
                          <ArrowDown aria-hidden="true" className="size-2.5" />
                        )
                      ) : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                className={cn(
                  "border-b border-border/35 last:border-0 transition-colors hover:bg-accent/25",
                )}
                key={row.id}
              >
                {row.values.map((cell, cellIndex) => {
                  const column = columns[cellIndex];
                  const numeric = row.numeric[cellIndex];
                  return (
                    <td
                      className={cn(
                        "px-3 text-[11.5px] leading-relaxed",
                        compact ? "py-1.5" : "py-2",
                        numeric ? "tabular-nums" : "",
                        column?.align === "right" && "text-right",
                        column?.align === "center" && "text-center",
                        cellIndex === 0 && asBool(props.highlight)
                          ? "font-medium text-foreground"
                          : "text-foreground/90",
                      )}
                      key={`${row.id}-${cellIndex}`}
                    >
                      {cell || <span className="text-muted-foreground/40">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption || query ? (
        <div className="flex items-center gap-2 border-t border-border/50 px-3 py-1.5 text-[10px] text-muted-foreground/70">
          {caption ? <span className="min-w-0 flex-1 truncate">{caption}</span> : <span className="flex-1" />}
          <span className="shrink-0 font-mono tabular-nums">
            {sorted.length}/{rows.length}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------- key value ------------------------------ */

function keyValuePairs(value: unknown) {
  return asArray(value)
    .slice(0, 40)
    .map((raw, index) => {
      if (Array.isArray(raw)) {
        return {
          key: `pair-${index}`,
          label: displayValue(raw[0]),
          value: displayValue(raw[1]),
        };
      }
      if (typeof raw === "string") {
        return { key: `pair-${index}`, label: raw, value: "" };
      }
      const record = asRecord(raw);
      return {
        key: itemKey(raw, index),
        label: asText(record.label ?? record.key ?? record.name, `Field ${index + 1}`),
        value: displayValue(record.value ?? record.text ?? record.content),
      };
    })
    .filter((pair) => pair.label);
}

export function KeyValue({ props }: DuiComponentProps) {
  const items = keyValuePairs(props.items);
  if (!items.length) return null;
  const columns = Math.round(clampNumber(props.columns, 1, 3, 1));
  const groups: Array<typeof items> = [];
  const perColumn = Math.ceil(items.length / columns);
  for (let index = 0; index < items.length; index += perColumn) {
    groups.push(items.slice(index, index + perColumn));
  }
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-2 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <div
        className={cn(
          "gap-x-8",
          columns === 3 && "grid grid-cols-1 sm:grid-cols-3",
          columns === 2 && "grid grid-cols-1 sm:grid-cols-2",
        )}
      >
        {groups.map((group, groupIndex) => (
          <dl className="divide-y divide-border/40" key={`group-${groupIndex}`}>
            {group.map((pair) => (
              <div
                className="flex items-baseline gap-3 py-1.5"
                key={`${pair.key}-${groupIndex}`}
              >
                <dt className="min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground">
                  {pair.label}
                </dt>
                <dd className="min-w-0 text-right text-[11.5px] font-medium text-foreground">
                  {pair.value || "—"}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- progress ------------------------------- */

export function Progress({ props }: DuiComponentProps) {
  const max = Math.max(1, asNumber(props.max, 100));
  const value = clampNumber(props.value, 0, max, 0);
  const percent = Math.round((value / max) * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-3">
        {asText(props.label, "") ? (
          <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
            {asText(props.label)}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        <p className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground">
          {value}
          {max !== 100 ? `/${max}` : "%"}
        </p>
      </div>
      <div className="mt-1.5">
        <ProgressBar aria-label={asText(props.label, "Progress")} value={percent} />
      </div>
      {asText(props.hint, "") ? (
        <p className="mt-1 text-[10px] text-muted-foreground/70">{asText(props.hint)}</p>
      ) : null}
    </div>
  );
}

/* --------------------------------- badge --------------------------------- */

export function BadgeView({ props }: DuiComponentProps) {
  const tone = asTone(props.tone);
  return (
    <Badge size="sm" variant={badgeVariant(tone)}>
      {asBool(props.dot) ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 rounded-full", toneDotClass(tone))}
        />
      ) : null}
      {asText(props.label, "")}
    </Badge>
  );
}

/* -------------------------------- timeline ------------------------------- */

function timelineIcon(status: unknown) {
  switch (status) {
    case "done":
    case "success":
      return CheckCircle2;
    case "active":
    case "running":
      return Circle;
    case "error":
    case "failed":
      return CircleX;
    default:
      return CircleDashed;
  }
}

export function Timeline({ props }: DuiComponentProps) {
  const items = asArray(props.items);
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-2 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <ol className="flex flex-col">
        {items.slice(0, 30).map((raw, index) => {
          const item = asRecord(raw);
          const status = asText(item.status, "");
          const Icon = timelineIcon(status);
          const tone = asTone(item.tone ?? (status === "error" ? "danger" : status === "done" ? "success" : "neutral"));
          return (
            <li className="flex gap-2.5" key={itemKey(raw, index)}>
              <span className="flex w-4 shrink-0 flex-col items-center">
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-3.5",
                    tone === "success" && "text-success-foreground",
                    tone === "danger" && "text-destructive-foreground",
                    tone === "warning" && "text-warning-foreground",
                    tone === "info" && "text-info-foreground",
                    tone === "neutral" && "text-muted-foreground/70",
                  )}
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
                  {asText(item.time ?? item.at, "") ? (
                    <span className="shrink-0 font-mono text-[9px] text-muted-foreground/60">
                      {asText(item.time ?? item.at)}
                    </span>
                  ) : null}
                </div>
                {asText(item.description ?? item.detail ?? item.text, "") ? (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {asText(item.description ?? item.detail ?? item.text)}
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

/* --------------------------------- chart --------------------------------- */

const CHART_COLORS: Record<string, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  chart1: "text-chart-1",
  chart2: "text-chart-2",
  chart3: "text-chart-3",
};

function chartSeries(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value as Record<string, unknown>)
      .slice(0, 60)
      .map(([label, point]) => ({
        label,
        value: asNumber(point, 0),
      }))
      .filter((point) => Number.isFinite(point.value));
  }
  return asArray(value)
    .slice(0, 60)
    .map((raw, index) => {
      if (typeof raw === "number") {
        return { label: String(index + 1), value: raw };
      }
      const record = asRecord(raw);
      return {
        label: asText(record.label ?? record.name ?? record.x, String(index + 1)),
        value: asNumber(record.value ?? record.y, 0),
      };
    })
    .filter((point) => Number.isFinite(point.value));
}

export function Chart({ props }: DuiComponentProps) {
  const series = useMemo(() => chartSeries(props.series), [props.series]);
  const gradientId = `dui-chart-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const height = Math.round(clampNumber(props.height, 80, 360, 160));
  const kind = props.kind === "line" || props.kind === "area" ? props.kind : "bar";
  const colorClass = CHART_COLORS[asText(props.color, "info")] ?? CHART_COLORS.info;
  if (!series.length) return null;

  const width = 640;
  const padX = 8;
  const padY = 10;
  const plotWidth = width - padX * 2;
  const plotHeight = height - padY * 2;
  const values = series.map((point) => point.value);
  const min = Math.min(0, ...values);
  const max = Math.max(...values, min + 1);
  const range = max - min || 1;
  const count = series.length;
  const xFor = (index: number) =>
    padX + (count <= 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth);
  const yFor = (value: number) =>
    padY + plotHeight - ((value - min) / range) * plotHeight;
  const points = series.map((point, index) => ({
    ...point,
    x: xFor(index),
    y: yFor(point.value),
  }));
  const linePath = points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
    )
    .join(" ");
  const areaPath = `${linePath} L${points[points.length - 1]?.x ?? 0},${padY + plotHeight} L${points[0]?.x ?? 0},${padY + plotHeight} Z`;
  const latest = series[series.length - 1];
  const labelEvery = count <= 8 ? 1 : Math.ceil(count / 5);

  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-card/25 p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {asText(props.title, "") ? (
            <p className="truncate text-[12px] font-medium text-foreground">
              {asText(props.title)}
            </p>
          ) : (
            <span />
          )}
        </div>
        <p className="shrink-0 text-right font-mono text-[11px] tabular-nums text-foreground">
          {latest.value.toLocaleString()}
          {asText(props.unit, "") ? (
            <span className="ms-0.5 text-muted-foreground">{asText(props.unit)}</span>
          ) : null}
        </p>
      </div>
      <div className={cn("mt-2", colorClass)}>
        <svg
          aria-label={asText(props.title, "Chart")}
          className="w-full overflow-visible"
          preserveAspectRatio="none"
          role="img"
          style={{ height }}
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.24" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((fraction) => (
            <line
              key={fraction}
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeWidth="1"
              x1={padX}
              x2={padX + plotWidth}
              y1={padY + plotHeight * fraction}
              y2={padY + plotHeight * fraction}
            />
          ))}
          {kind === "bar" ? (
            <g>
              {points.map((point, index) => {
                const barWidth = Math.max(
                  5,
                  Math.min(42, (plotWidth / Math.max(count, 1)) * 0.5),
                );
                return (
                  <rect
                    fill="currentColor"
                    fillOpacity="0.72"
                    height={Math.max(2, padY + plotHeight - point.y)}
                    key={`${point.label}-${index}`}
                    rx="2.5"
                    width={barWidth}
                    x={point.x - barWidth / 2}
                    y={point.y}
                  >
                    <title>{`${point.label}: ${point.value}`}</title>
                  </rect>
                );
              })}
            </g>
          ) : (
            <>
              {kind === "area" ? (
                <path d={areaPath} fill={`url(#${gradientId})`} />
              ) : null}
              <path
                d={linePath}
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
              />
              {points.map((point, index) => (
                <circle
                  cx={point.x}
                  cy={point.y}
                  fill="currentColor"
                  key={`${point.label}-${index}`}
                  r="2.4"
                  stroke="var(--card)"
                  strokeWidth="1.5"
                >
                  <title>{`${point.label}: ${point.value}`}</title>
                </circle>
              ))}
            </>
          )}
        </svg>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-1 font-mono text-[9px] text-muted-foreground/60">
        {series.map((point, index) =>
          index % labelEvery === 0 || index === count - 1 ? (
            <span
              className={cn("truncate", index === count - 1 && "text-right")}
              key={`${point.label}-${index}`}
            >
              {point.label}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

/* --------------------------------- code ---------------------------------- */

export function Code({ props }: DuiComponentProps) {
  const code = asText(props.code, "");
  if (!code) return null;
  return (
    <CodeBlock
      className="my-0"
      code={code}
      compact={asBool(props.compact, true)}
      filename={asText(props.filename, "") || undefined}
      language={asText(props.language, "") || undefined}
    />
  );
}

/* ------------------------------- json viewer ----------------------------- */

export function Json({ props }: DuiComponentProps) {
  const title = asText(props.title, "");
  let json = "";
  try {
    json = JSON.stringify(props.value ?? null, null, 2);
  } catch {
    json = String(props.value);
  }
  const block = (
    <CodeBlock
      className="my-0"
      code={json.slice(0, 60_000)}
      compact
      filename={title || "data.json"}
      language="json"
    />
  );
  if (!asBool(props.collapsed)) return <div className="min-w-0">{block}</div>;
  return (
    <details className="group min-w-0">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-[11px] text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <span className="inline-block transition-transform group-open:rotate-90">›</span>
        {title || "View JSON"}
      </summary>
      <div className="mt-2">{block}</div>
    </details>
  );
}


