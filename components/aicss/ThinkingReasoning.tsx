"use client";

import { cn } from "@/lib/utils";
import {
  Atom,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  Clock,
  Database,
  ExternalLink,
  FileDiff,
  FileText,
  Globe,
  LayoutDashboard,
  Lightbulb,
  ListTodo,
  LoaderCircle,
  ShieldAlert,
  Table as TableIcon,
  Terminal,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

// Geometry
const STREAM_MAX_H = 180;
const OPEN_MAX_H = 420;
const FADE = 16;

/* ---------------- types ---------------- */

export type ToolChipPart = {
  id?: string;
  type?: string;
  toolName?: string;
  state?: string;
  input?: unknown;
  result?: unknown;
  error?: string;
};

/** Ordered stream: reasoning text and tool calls, in the order they happened. */
export type ThoughtPart =
  | { type: "text"; text: string }
  | { type: "tool"; part: ToolChipPart };

type Section = { title: string | null; paragraphs: string[] };

type RowModel =
  | { kind: "text"; title: string | null; paragraphs: string[] }
  | { kind: "tools"; parts: ToolChipPart[] }
  | { kind: "node"; node: ReactNode; label: string }; // legacy tools blob

export type ReasoningBlockProps = {
  durationMs?: number;
  streaming?: boolean;
  /** Preferred: interleaved stream. Tools render inline where they occurred. */
  parts?: ThoughtPart[];
  /** Custom chip renderer (e.g. wrap ToolChip in a Popover / your ToolCall). */
  renderTool?: (part: ToolChipPart) => ReactNode;
  /** Legacy fallback: text first, tools appended as one row at the end. */
  text?: string;
  toolCount?: number;
  tools?: ReactNode;
  toolsLabel?: string;
  className?: string;
};

/* ---------------- helpers ---------------- */

function isToolRunning(part: ToolChipPart) {
  return (
    part.state === "running" ||
    part.state === "input-streaming" ||
    part.state === "input-available" ||
    part.state === "partial-call" ||
    part.state === "call"
  );
}

function isToolFailed(part: ToolChipPart) {
  return part.state === "output-error" || part.state === "error";
}

function toolDisplayName(part: ToolChipPart) {
  const raw = part.toolName ?? (part.type?.startsWith("tool-") ? part.type.slice(5) : "tool");
  return raw.replace(/[-_]+/g, " ");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** First human-readable argument, for tools without a bespoke row renderer. */
function firstString(input: Record<string, unknown>) {
  for (const key of [
    "url",
    "query",
    "title",
    "path",
    "filename",
    "expression",
    "text",
    "summary",
  ]) {
    const value = readString(input[key]);
    if (value) return value;
  }
  for (const value of Object.values(input)) {
    const text = readString(value);
    if (text) return text;
  }
  return undefined;
}

type ToolMeta = { icon: typeof Wrench; label: string; runningLabel: string };

const TOOL_META: Record<string, ToolMeta> = {
  get_current_time: {
    icon: Clock,
    label: "Checked the time",
    runningLabel: "Checking the time",
  },
  calculate: {
    icon: Calculator,
    label: "Ran a calculation",
    runningLabel: "Running a calculation",
  },
  search_memories: {
    icon: Database,
    label: "Searched memories",
    runningLabel: "Searching memories",
  },
  save_memory: {
    icon: Lightbulb,
    label: "Saved a memory",
    runningLabel: "Saving a memory",
  },
  fetch_url: {
    icon: Globe,
    label: "Read a page",
    runningLabel: "Reading a page",
  },
  render_table: {
    icon: TableIcon,
    label: "Built a table",
    runningLabel: "Building a table",
  },
  render_task_list: {
    icon: ListTodo,
    label: "Drew up a plan",
    runningLabel: "Drawing up a plan",
  },
  render_ui: {
    icon: LayoutDashboard,
    label: "Worked on an interface",
    runningLabel: "Working on an interface",
  },
  use_skill: {
    icon: BookOpen,
    label: "Loaded a skill",
    runningLabel: "Loading a skill",
  },
  propose_file_change: {
    icon: FileDiff,
    label: "Proposed a file change",
    runningLabel: "Preparing a file change",
  },
  close_chat: {
    icon: ShieldAlert,
    label: "Assessed the request",
    runningLabel: "Assessing the request",
  },
};

function toolMeta(part: ToolChipPart): ToolMeta {
  const name =
    part.toolName ?? (part.type?.startsWith("tool-") ? part.type.slice(5) : "");
  return (
    TOOL_META[name] ?? {
      icon: Wrench,
      label: `Used ${toolDisplayName(part)}`,
      runningLabel: `Using ${toolDisplayName(part)}`,
    }
  );
}

function looksLikeUrl(value: string) {
  return (
    /^https?:\/\//i.test(value) ||
    /^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(value)
  );
}

function ToolUrl({ url }: { url: string }) {
  let href = url.trim();
  if (!/^https?:\/\//i.test(href) && looksLikeUrl(href)) {
    href = `https://${href}`;
  }

  let host = href;
  let path = "";
  try {
    const parsed = new URL(href);
    host = parsed.hostname.replace(/^www\./, "") || href;
    path = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    /* keep the raw value */
  }

  return (
    <a
      className="group/link inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm align-bottom outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      href={href}
      rel="noreferrer"
      target="_blank"
      title={url}
    >
      <span className="truncate">
        <span className="font-medium text-foreground/85 transition-colors duration-150 group-hover/link:text-foreground">
          {host}
        </span>
        {path ? (
          <span className="text-muted-foreground/70">{path}</span>
        ) : null}
      </span>
      <ExternalLink
        aria-hidden="true"
        className="size-3 shrink-0 opacity-0 transition-opacity duration-150 group-focus-visible/link:opacity-60 group-hover/link:opacity-60"
      />
    </a>
  );
}

function ToolDetail({ part }: { part: ToolChipPart }) {
  const input = asRecord(part.input);
  const result = asRecord(part.result);
  const name =
    part.toolName ?? (part.type?.startsWith("tool-") ? part.type.slice(5) : "");

  if (isToolFailed(part)) {
    return (
      <span className="text-destructive-foreground">
        {part.error || "The tool could not finish."}
      </span>
    );
  }

  switch (name) {
    case "fetch_url": {
      const sources = Array.isArray(result.sources) ? result.sources : [];
      const source = asRecord(sources[0]);
      const url =
        readString(input.url) ??
        readString(result.url) ??
        readString(source.url);
      if (url) return <ToolUrl url={url} />;
      return readString(source.title) ?? readString(result.title) ?? null;
    }

    case "save_memory": {
      const title =
        readString(result.title) ??
        readString(input.title) ??
        readString(result.summary) ??
        readString(input.summary);
      const kind =
        readString(result.memoryKind) ?? readString(input.kind);
      if (!title && !kind) return null;
      return (
        <span className="flex min-w-0 items-center gap-1.5">
          {title ? (
            <span className="truncate text-foreground/80">{`\u201c${title}\u201d`}</span>
          ) : null}
          {kind ? (
            <span className="shrink-0 rounded-[3px] bg-muted/60 px-1 py-px font-mono text-[9px] uppercase tracking-[0.06em] text-muted-foreground">
              {kind}
            </span>
          ) : null}
        </span>
      );
    }

    case "search_memories": {
      const query = readString(input.query) ?? readString(result.query);
      const count = Array.isArray(result.memories)
        ? result.memories.length
        : undefined;
      return (
        <span className="flex min-w-0 items-baseline gap-1">
          <span className="truncate text-foreground/80">
            {query ? `\u201c${query}\u201d` : "Pinned and recent memories"}
          </span>
          {typeof count === "number" ? (
            <span className="shrink-0 text-muted-foreground/60">
              · {count} found
            </span>
          ) : null}
        </span>
      );
    }

    case "calculate": {
      const expression =
        readString(input.expression) ?? readString(result.expression);
      const value =
        readString(result.formatted) ??
        (typeof result.value === "number" ? String(result.value) : undefined);
      if (!expression) return null;
      return (
        <span className="flex min-w-0 items-baseline gap-1 font-mono text-[11.5px] tabular-nums">
          <span className="truncate text-foreground/80">{expression}</span>
          {value ? (
            <>
              <span className="text-muted-foreground/50">=</span>
              <span className="shrink-0 font-medium text-foreground">
                {value}
              </span>
            </>
          ) : null}
        </span>
      );
    }

    case "get_current_time": {
      const local = readString(result.local);
      const zone =
        readString(result.timezone) ?? readString(input.timezone);
      if (!local && !zone) return null;
      return (
        <span className="block truncate" title={zone}>
          {local ?? zone}
        </span>
      );
    }

    case "close_chat": {
      const reason = readString(result.reason) ?? readString(input.reason);
      const confidence =
        typeof result.confidence === "number"
          ? result.confidence
          : typeof input.confidence === "number"
            ? input.confidence
            : undefined;
      const closed = result.closed === true;
      const risk = readString(result.risk) ?? readString(input.risk);
      return (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "shrink-0 rounded-[3px] px-1 py-px font-mono text-[9px] uppercase tracking-[0.06em]",
                closed
                  ? "bg-warning/15 text-warning-foreground"
                  : "bg-muted/60 text-muted-foreground",
              )}
            >
              {closed ? "closed" : "warned"}
            </span>
            {risk ? (
              <span className="shrink-0 text-[10px] text-muted-foreground/60">
                {risk}
              </span>
            ) : null}
            {typeof confidence === "number" ? (
              <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/60">
                · {Math.round(confidence * 100)}%
              </span>
            ) : null}
          </span>
          {reason ? (
            <span className="truncate text-foreground/80" title={reason}>
              {reason}
            </span>
          ) : null}
        </span>
      );
    }

    default: {
      const detail =
        readString(result.title) ?? firstString(input) ?? firstString(result);
      if (!detail) return null;
      if (looksLikeUrl(detail)) return <ToolUrl url={detail} />;
      return <span className="block truncate">{detail}</span>;
    }
  }
}

function ToolThoughtRow({
  part,
  isLast,
}: {
  part: ToolChipPart;
  isLast: boolean;
}) {
  const running = isToolRunning(part);
  const failed = isToolFailed(part);
  const meta = toolMeta(part);
  const Icon = meta.icon;

  return (
    <Row
      active={running}
      className="motion-safe:animate-[thought-row-in_180ms_cubic-bezier(0.23,1,0.32,1)_both] motion-reduce:animate-none"
      failed={failed}
      isLast={isLast}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "mt-px grid size-6 shrink-0 place-items-center rounded-md border border-border/70 bg-muted/30 text-muted-foreground transition-colors duration-150",
            running && "border-info/30 bg-info/8 text-info-foreground",
            failed && "border-destructive/30 bg-destructive/8 text-destructive-foreground",
          )}
        >
          <Icon className="size-3.5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium leading-5 text-foreground">
            {running ? meta.runningLabel : meta.label}
          </p>
          <div className="mt-0.5 min-w-0 text-[12px] leading-5 text-muted-foreground">
            <ToolDetail part={part} />
          </div>
        </div>
      </div>
    </Row>
  );
}

/** `## Title` or `**Title**` lines start a step; everything else is body text. */
function parseReasoning(text: string): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  let buf: string[] = [];

  const flush = () => {
    if (current && buf.length) current.paragraphs.push(buf.join(" "));
    buf = [];
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const h = /^#{1,6}\s+(.+)$/.exec(line) ?? /^\*\*([^*]+)\*\*:?$/.exec(line);
    if (h) {
      flush();
      current = { title: h[1].replace(/:$/, "").trim(), paragraphs: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { title: null, paragraphs: [] };
      sections.push(current);
    }
    buf.push(line);
  }
  flush();
  return sections.filter((s) => s.title || s.paragraphs.length);
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**"))
          return (
            <strong className="font-medium text-foreground" key={i}>
              {p.slice(2, -2)}
            </strong>
          );
        if (p.startsWith("`") && p.endsWith("`"))
          return (
            <code className="rounded-sm bg-code px-1 py-px text-[13px] text-foreground" key={i}>
              {p.slice(1, -1)}
            </code>
          );
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

function Caret() {
  return (
    <span
      aria-hidden
      className="ml-1 inline-block h-3.5 w-1.5 translate-y-[3px] rounded-[2px] bg-foreground/60 motion-safe:animate-caret-blink"
    />
  );
}

function Row({
  active,
  failed,
  isLast,
  title,
  className,
  children,
}: {
  active?: boolean;
  failed?: boolean;
  isLast?: boolean;
  title?: string | null;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex gap-3", className)}>
      <div className="flex w-4 shrink-0 flex-col items-center">
        {active ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" />
        ) : failed ? (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-destructive/10">
            <TriangleAlert
              className="size-2.5 text-destructive-foreground"
              strokeWidth={3}
            />
          </span>
        ) : (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted">
            <Check className="size-2.5 text-muted-foreground" strokeWidth={3} />
          </span>
        )}
        {!isLast && <span aria-hidden className="mt-1 w-px flex-1 bg-border" />}
      </div>
      <div className={cn("min-w-0 flex-1", !isLast && "pb-4")}>{title && (
        <p className="text-sm font-medium leading-5 text-foreground">{title}</p>
      )}
        {children}
      </div>
    </div>
  );
}

/* ---------------- component ---------------- */

export const ReasoningBlock = memo(function ReasoningBlock({
  durationMs,
  streaming = false,
  parts,
  renderTool,
  text = "",
  toolCount = 0,
  tools,
  toolsLabel,
  className,
}: ReasoningBlockProps) {
  const [open, setOpen] = useState(false);
  const [fade, setFade] = useState({ top: false, bottom: true });
  const [contentH, setContentH] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const startRef = useRef(0);
  const roRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    if (!streaming) return;
    startRef.current = performance.now();
    const id = window.setInterval(
      () => setElapsed(performance.now() - startRef.current),
      200,
    );
    return () => {
      window.clearInterval(id);
    };
  }, [streaming]);

  const streamRef = useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (el) {
      const measure = () => setContentH(el.offsetHeight);
      measure();
      roRef.current = new ResizeObserver(measure);
      roRef.current.observe(el);
    }
  }, []);

  // Build the timeline: text sections and tool groups, interleaved in order.
  const rows = useMemo<RowModel[]>(() => {
    const out: RowModel[] = [];
    if (parts) {
      let textBuf: string[] = [];
      let toolBuf: ToolChipPart[] = [];
      const flushText = () => {
        if (!textBuf.length) return;
        for (const s of parseReasoning(textBuf.join("\n\n"))) out.push({ kind: "text", ...s });
        textBuf = [];
      };
      const flushTools = () => {
        if (!toolBuf.length) return;
        out.push({ kind: "tools", parts: toolBuf });
        toolBuf = [];
      };
      for (const p of parts) {
        if (p.type === "text") {
          flushTools();
          if (p.text) textBuf.push(p.text);
        } else {
          flushText();
          toolBuf.push(p.part);
        }
      }
      flushText();
      flushTools();
      return out;
    }
    // Legacy: text, then one tools row at the end.
    for (const s of parseReasoning(text)) out.push({ kind: "text", ...s });
    if (toolCount > 0 && tools != null)
      out.push({
        kind: "node",
        node: tools,
        label: toolsLabel ?? (toolCount === 1 ? "Tool call" : "Tool activity"),
      });
    return out;
  }, [parts, text, tools, toolCount, toolsLabel]);

  const hasContent = rows.length > 0;
  const expanded = streaming || open;
  const scrollable = !streaming && open;
  const maxH = streaming ? STREAM_MAX_H : OPEN_MAX_H;
  const capped = contentH > maxH;
  const viewH = capped ? maxH : contentH;
  const translate = !scrollable && capped ? maxH - FADE - contentH : 0;
  const showTop = scrollable ? fade.top : capped;
  const showBottom = scrollable ? fade.bottom : capped;
  const mask = capped
    ? `linear-gradient(to bottom, transparent 0, #000 ${showTop ? FADE : 0}px, #000 calc(100% - ${showBottom ? FADE : 0}px), transparent 100%)`
    : "none";

  const ms = durationMs ?? elapsed;
  const totalS = Math.round(ms / 1000);
  const wholeS = Math.max(1, totalS);
  const durationWords =
    wholeS >= 60
      ? `${Math.floor(wholeS / 60)} minute${Math.floor(wholeS / 60) === 1 ? "" : "s"}${
          wholeS % 60 ? ` ${wholeS % 60} second${wholeS % 60 === 1 ? "" : "s"}` : ""
        }`
      : `${wholeS} second${wholeS === 1 ? "" : "s"}`;

  const onScroll = () => {
    const el = viewportRef.current;
    if (!el) return;
    setFade({
      top: el.scrollTop > 1,
      bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1,
    });
  };

  const toggle = () => {
    if (streaming) return;
    const next = !open;
    if (next) {
      setFade({ top: false, bottom: true });
      if (viewportRef.current) viewportRef.current.scrollTop = 0;
    }
    setOpen(next);
  };

  if (!streaming && !hasContent) return null;

  return (
    <div
      aria-busy={streaming}
      className={cn("mb-2 max-w-[68ch]", className)}
    >
      <button
        aria-expanded={expanded}
        className={cn(
          "flex items-center gap-2 rounded-md text-[15px] text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          streaming ? "cursor-default" : "cursor-pointer transition-colors hover:text-foreground",
        )}
        disabled={streaming}
        onClick={toggle}
        type="button"
      >
        <Atom
          aria-hidden="true"
          className={cn(
            "size-4.5 shrink-0 text-info-foreground",
            streaming && "motion-safe:animate-pulse",
          )}
        />
        <span className="text-foreground/80">
          {streaming ? "Thinking" : `Thought for ${durationWords}`}
        </span>
        {!streaming && (
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground/70 transition-transform duration-200",
              open && "rotate-180",
            )}
          />
        )}
      </button>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              "transition-[height] duration-200 ease-out motion-reduce:transition-none",
              hasContent && "mt-2 border-s border-border/60 ps-3",
              scrollable
                ? "overflow-y-auto overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
                : "overflow-hidden",
            )}
            onScroll={scrollable ? onScroll : undefined}
            ref={viewportRef}
            style={{ height: viewH, WebkitMaskImage: mask, maskImage: mask }}
          >
            <div
              className={cn(!scrollable && "transition-transform duration-300 ease-out motion-reduce:transition-none")}
              ref={streamRef}
              style={{ transform: `translateY(${translate}px)` }}
            >
              {rows.map((row, i) => {
                const isLast = i === rows.length - 1;

                if (row.kind === "text") {
                  return (
                    <Row active={streaming && isLast} isLast={isLast} key={i} title={row.title}>
                      {row.paragraphs.length > 0 && (
                        <div className={cn("space-y-2", row.title && "mt-1.5")}>
                          {row.paragraphs.map((p, j) => (
                            <p className="text-sm leading-5 text-muted-foreground" key={j}>
                              <Inline text={p} />
                              {streaming && isLast && j === row.paragraphs.length - 1 && <Caret />}
                            </p>
                          ))}
                        </div>
                      )}
                    </Row>
                  );
                }

                if (row.kind === "tools") {
                  return (
                    <Fragment key={i}>
                      {row.parts.map((p, j) =>
                        renderTool ? (
                          <Row active={isToolRunning(p)} isLast={isLast && j === row.parts.length - 1} key={p.id ?? j}>
                            {renderTool(p)}
                          </Row>
                        ) : (
                          <ToolThoughtRow
                            isLast={isLast && j === row.parts.length - 1}
                            key={p.id ?? `${i}-${j}`}
                            part={p}
                          />
                        ),
                      )}
                    </Fragment>
                  );
                }

                return (
                  <Row isLast={isLast} key={i} title={row.label}>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">{row.node}</div>
                  </Row>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

/* ---------------- inline tool chip ---------------- */

export function ToolChip({
  part,
  onClick,
  className,
}: {
  part: ToolChipPart;
  onClick?: () => void;
  className?: string;
}) {
  const name = toolDisplayName(part);
  const input = (part.input ?? {}) as Record<string, unknown>;
  const url = typeof input.url === "string" ? input.url : undefined;
  const query = typeof input.query === "string" ? input.query : undefined;

  let host: string | undefined;
  if (url) {
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      /* not a URL */
    }
  }

  const label = host ?? query ?? name;
  const running = isToolRunning(part);
  const failed = isToolFailed(part);

  const Icon = failed
    ? TriangleAlert
    : running
      ? LoaderCircle
      : host || /web|search|fetch|browse|http/.test(name)
        ? Globe
        : /bash|shell|exec|terminal/.test(name)
          ? Terminal
          : /read|file|grep/.test(name)
            ? FileText
            : Wrench;

  return (
    <button
      className={cn(
        "inline-flex h-7 max-w-44 shrink-0 items-center gap-1.5 text-muted-foreground outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
      onClick={onClick}
      title={name}
      type="button"
    >
      <Icon className={cn("size-3.5 shrink-0", running && "animate-spin", failed && "text-destructive")} />
      <span className="truncate">{label}</span>
    </button>
  );
}