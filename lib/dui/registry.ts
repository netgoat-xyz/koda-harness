import type {
  DuiCategory,
  DuiPropSpec,
  DuiSchemaEntry,
} from "@/lib/dui/types";
import {
  action,
  arr,
  bool,
  json,
  num,
  obj,
  oneOf,
  required,
  str,
  text,
  tone,
  typeLabel,
} from "@/lib/dui/schema";

export type DuiComponentMeta = {
  name: string;
  aliases: readonly string[];
  category: DuiCategory;
  description: string;
  props: Record<string, DuiPropSpec>;
  children: boolean;
  /** Interactive action props this component accepts. */
  actions?: readonly string[];
};

const buttonVariant = oneOf([
  "default",
  "secondary",
  "outline",
  "ghost",
  "link",
  "destructive",
]);

const COMPONENTS: DuiComponentMeta[] = [
  /* ------------------------------- layout -------------------------------- */
  {
    name: "Stack",
    aliases: ["stack", "col", "column"],
    category: "layout",
    description: "Vertical flow. The default container for most content.",
    props: {
      gap: num(0, 8),
      align: oneOf(["start", "center", "end", "stretch"]),
      padding: bool(),
      divided: bool(),
    },
    children: true,
  },
  {
    name: "Row",
    aliases: ["row", "hstack"],
    category: "layout",
    description: "Horizontal flow with optional wrapping.",
    props: {
      gap: num(0, 8),
      align: oneOf(["start", "center", "end", "baseline"]),
      justify: oneOf(["start", "center", "end", "between"]),
      wrap: bool(),
      dividers: bool(),
    },
    children: true,
  },
  {
    name: "Grid",
    aliases: ["grid"],
    category: "layout",
    description: "Responsive grid. Children flow into equal columns.",
    props: {
      cols: num(1, 6, ["columns"]),
      gap: num(0, 8),
      align: oneOf(["start", "center", "end", "stretch"]),
    },
    children: true,
  },
  {
    name: "Container",
    aliases: ["container", "box"],
    category: "layout",
    description: "Centered content width with optional padding.",
    props: {
      width: oneOf(["sm", "md", "lg", "full"], ["size"]),
      padding: bool(),
    },
    children: true,
  },
  {
    name: "SplitPane",
    aliases: ["splitpane", "split"],
    category: "layout",
    description: "Two panes side by side or stacked, with a settable ratio.",
    props: {
      ratio: num(0.2, 0.8),
      direction: oneOf(["horizontal", "vertical"]),
      gap: num(0, 8),
    },
    children: true,
  },
  {
    name: "Tabs",
    aliases: ["tabs", "tab"],
    category: "layout",
    description: "Tabbed panels. Labels pair with children in order.",
    props: {
      labels: arr(str(48), 8, ["tabs"]),
      value: str(48),
      variant: oneOf(["default", "underline"]),
    },
    children: true,
  },
  {
    name: "Accordion",
    aliases: ["accordion"],
    category: "layout",
    description:
      "Disclosure sections. Use labels with children, or items with text.",
    props: {
      labels: arr(str(80), 10),
      items: arr(obj(), 10),
      multiple: bool(),
    },
    children: true,
  },
  {
    name: "Separator",
    aliases: ["separator", "sep", "divider", "rule"],
    category: "layout",
    description: "A thin divider with an optional label.",
    props: {
      label: str(80),
      orientation: oneOf(["horizontal", "vertical"]),
    },
    children: false,
  },
  {
    name: "ScrollArea",
    aliases: ["scrollarea", "scroll"],
    category: "layout",
    description: "Constrains tall content with a scrollbar.",
    props: {
      height: num(80, 720),
      maxHeight: num(120, 800),
    },
    children: true,
  },

  /* -------------------------------- data --------------------------------- */
  {
    name: "Stat",
    aliases: ["stat", "metric", "statcard", "metriccard"],
    category: "data",
    description: "A single number or value with a label and optional change.",
    props: {
      label: required(str(80, ["name", "title"])),
      value: required(json(["text"])),
      delta: str(40, ["change"]),
      trend: oneOf(["up", "down", "flat"]),
      hint: str(160),
      tone,
      icon: str(24),
    },
    children: false,
  },
  {
    name: "StatGroup",
    aliases: ["statgroup", "stats", "metrics"],
    category: "data",
    description: "A compact row of stats.",
    props: {
      items: required(arr(obj(), 8)),
      columns: num(1, 6),
      title: str(120),
    },
    children: false,
  },
  {
    name: "DataTable",
    aliases: ["datatable", "table"],
    category: "data",
    description:
      "Sortable, filterable table. Rows are arrays of cell values or objects keyed by column.",
    props: {
      columns: required(arr(json(), 10, ["headers"])),
      rows: required(arr(json(), 80)),
      title: str(120),
      caption: str(240),
      sort: bool(),
      filter: bool(),
      compact: bool(),
      highlight: bool(["highlightFirstColumn"]),
    },
    children: false,
  },
  {
    name: "KeyValue",
    aliases: ["keyvalue", "kv", "facts"],
    category: "data",
    description: "Label/value rows for metadata or settings.",
    props: {
      items: required(arr(json(), 30)),
      columns: num(1, 3),
      title: str(120),
    },
    children: false,
  },
  {
    name: "Progress",
    aliases: ["progress", "meter", "bar"],
    category: "data",
    description: "A labelled progress bar.",
    props: {
      value: required(num(0, 100, ["pct", "percent"])),
      max: num(1, 100),
      label: str(120),
      hint: str(160),
      tone,
    },
    children: false,
  },
  {
    name: "Badge",
    aliases: ["badge", "pill", "status"],
    category: "data",
    description: "A short status label.",
    props: {
      label: required(str(48, ["text", "value"])),
      tone,
      dot: bool(),
      icon: str(24),
    },
    children: false,
  },
  {
    name: "Timeline",
    aliases: ["timeline", "events"],
    category: "data",
    description: "A vertical sequence of events with time and status.",
    props: {
      items: required(arr(obj(), 30)),
      title: str(120),
    },
    children: false,
  },
  {
    name: "Chart",
    aliases: ["chart", "graph"],
    category: "data",
    description: "A small bar, line, or area chart from labelled points.",
    props: {
      series: required(arr(json(), 60, ["data", "points"])),
      kind: oneOf(["bar", "line", "area"], ["type"]),
      title: str(120),
      unit: str(20),
      height: num(80, 360),
      color: oneOf(["info", "success", "warning", "danger", "chart1", "chart2"]),
    },
    children: false,
  },
  {
    name: "CodeBlock",
    aliases: ["codeblock", "code", "snippet"],
    category: "data",
    description: "Syntax-highlighted code with copy.",
    props: {
      code: required(text(60_000, ["value", "content"])),
      language: str(32, ["lang"]),
      filename: str(200, ["path", "title"]),
      wrap: bool(),
      compact: bool(),
    },
    children: false,
  },
  {
    name: "JsonViewer",
    aliases: ["jsonviewer", "json"],
    category: "data",
    description: "A collapsible JSON tree.",
    props: {
      value: required(json(["data"])),
      title: str(120),
      collapsed: bool(),
    },
    children: false,
  },

  /* ----------------------------- interactive ----------------------------- */
  {
    name: "Button",
    aliases: ["button", "btn"],
    category: "interactive",
    description: "A button that dispatches a declared action.",
    props: {
      label: required(str(80, ["text", "title"])),
      action: action(["onClick", "on", "click"]),
      payload: json(),
      variant: buttonVariant,
      size: oneOf(["sm", "default", "lg"]),
      icon: str(24),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Input",
    aliases: ["input", "field", "textfield"],
    category: "interactive",
    description: "A single-line field. Pressing Enter can dispatch an action.",
    props: {
      name: str(60),
      label: str(120),
      placeholder: str(120),
      value: str(400),
      type: oneOf(["text", "email", "number", "password", "search"]),
      action: action(["on", "onChange", "submit"]),
      required: bool(),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Textarea",
    aliases: ["textarea", "multiline"],
    category: "interactive",
    description: "A multi-line field.",
    props: {
      name: str(60),
      label: str(120),
      placeholder: str(160),
      value: str(8_000),
      rows: num(2, 12),
      action: action(["on", "onChange"]),
      required: bool(),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Select",
    aliases: ["select", "dropdown", "picker"],
    category: "interactive",
    description: "Choose one option.",
    props: {
      name: str(60),
      label: str(120),
      options: required(arr(obj(), 30)),
      value: str(200),
      placeholder: str(80),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Checkbox",
    aliases: ["checkbox", "check"],
    category: "interactive",
    description: "A boolean checkbox with a label.",
    props: {
      name: str(60),
      label: str(160),
      checked: bool(["value"]),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Switch",
    aliases: ["switch", "toggle"],
    category: "interactive",
    description: "A boolean switch with a label.",
    props: {
      name: str(60),
      label: str(160),
      checked: bool(["value"]),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Slider",
    aliases: ["slider", "range"],
    category: "interactive",
    description: "Numeric selection between a minimum and maximum.",
    props: {
      name: str(60),
      label: str(120),
      min: num(-1_000_000, 1_000_000),
      max: num(-1_000_000, 1_000_000),
      step: num(0.01, 1_000),
      value: num(-1_000_000, 1_000_000),
      unit: str(16),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "DatePicker",
    aliases: ["datepicker", "date"],
    category: "interactive",
    description: "Choose a date.",
    props: {
      name: str(60),
      label: str(120),
      value: str(40),
      min: str(40),
      max: str(40),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "RadioGroup",
    aliases: ["radiogroup", "radio", "choice"],
    category: "interactive",
    description: "Choose one of a few options.",
    props: {
      name: str(60),
      label: str(120),
      options: required(arr(obj(), 12)),
      value: str(200),
      action: action(["on", "onChange"]),
      disabled: bool(),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Form",
    aliases: ["form"],
    category: "interactive",
    description:
      "Collect a few fields, then dispatch one action with their values.",
    props: {
      fields: required(arr(obj(), 12)),
      submit: required(action(["action"])),
      submitLabel: str(60),
      title: str(120),
      description: str(300),
      columns: num(1, 2),
      success: str(200),
    },
    children: true,
    actions: ["submit"],
  },

  /* ------------------------------- content ------------------------------- */
  {
    name: "Markdown",
    aliases: ["markdown", "md", "prose"],
    category: "content",
    description: "Rich text with Markdown formatting.",
    props: {
      text: required(text(20_000, ["value", "content"])),
      compact: bool(),
    },
    children: false,
  },
  {
    name: "Text",
    aliases: ["text", "label", "copy"],
    category: "content",
    description: "A short line of text.",
    props: {
      value: required(text(4_000, ["text", "content"])),
      size: oneOf(["xs", "sm", "base", "lg"]),
      tone,
      weight: oneOf(["normal", "medium", "semibold"]),
      mono: bool(),
    },
    children: false,
  },
  {
    name: "Callout",
    aliases: ["callout", "note", "notice"],
    category: "content",
    description: "A compact note or explanation.",
    props: {
      text: required(text(4_000, ["body", "value"])),
      title: str(120),
      tone,
      icon: str(24),
    },
    children: false,
  },
  {
    name: "Alert",
    aliases: ["alert", "warning"],
    category: "content",
    description: "A stronger message that may include one action.",
    props: {
      text: required(text(4_000, ["body", "value"])),
      title: str(120),
      tone,
      icon: str(24),
      action: action(["on"]),
      actionLabel: str(60),
    },
    children: false,
    actions: ["action"],
  },
  {
    name: "Avatar",
    aliases: ["avatar", "person"],
    category: "content",
    description: "A person or agent avatar.",
    props: {
      name: required(str(80, ["label", "text"])),
      src: str(2_000),
      size: num(16, 64),
      status: oneOf(["online", "away", "busy", "offline"]),
      color: str(24),
    },
    children: false,
  },
  {
    name: "Image",
    aliases: ["image", "img", "picture"],
    category: "content",
    description: "An image with an optional caption.",
    props: {
      src: required(str(4_000, ["url", "href"])),
      alt: str(200),
      caption: str(240),
      fit: oneOf(["cover", "contain"]),
      height: num(80, 640),
    },
    children: false,
  },
  {
    name: "FilePreview",
    aliases: ["filepreview", "file"],
    category: "content",
    description: "A file card with optional preview text.",
    props: {
      name: required(str(240, ["path", "title", "filename"])),
      path: str(400),
      size: str(24),
      kind: str(40, ["type"]),
      preview: text(12_000, ["content", "text"]),
      language: str(32),
      url: str(2_000, ["href"]),
    },
    children: false,
  },
  {
    name: "Card",
    aliases: ["card", "panel"],
    category: "content",
    description: "Grouped content with an optional title and footer.",
    props: {
      title: str(120),
      description: str(300),
      footer: str(200),
      tone,
      interactive: bool(),
      action: action(["onClick", "on"]),
    },
    children: true,
    actions: ["action"],
  },
  {
    name: "List",
    aliases: ["list", "bullets"],
    category: "content",
    description: "A list of short items.",
    props: {
      items: required(arr(json(), 30)),
      title: str(120),
      style: oneOf(["bullet", "number", "check", "plain"]),
      compact: bool(),
    },
    children: false,
  },
  {
    name: "EmptyState",
    aliases: ["emptystate", "empty"],
    category: "content",
    description: "A quiet empty state with an optional action.",
    props: {
      title: required(str(120)),
      description: str(300),
      icon: str(24),
      action: action(["on"]),
      actionLabel: str(60),
    },
    children: false,
    actions: ["action"],
  },

  /* -------------------------------- agent -------------------------------- */
  {
    name: "AgentStatus",
    aliases: ["agentstatus", "agent"],
    category: "agent",
    description: "A compact status line for one agent or sub-agent.",
    props: {
      name: required(str(80, ["agent", "label"])),
      role: str(120),
      status: oneOf(["idle", "working", "waiting", "done", "error"]),
      detail: str(240),
      progress: num(0, 100),
      color: str(24),
      avatar: str(2_000),
    },
    children: false,
  },
  {
    name: "AgentActivity",
    aliases: ["agentactivity", "activity"],
    category: "agent",
    description: "A short feed of what each agent is doing.",
    props: {
      entries: required(arr(obj(), 30, ["items"])),
      title: str(120),
    },
    children: false,
  },
  {
    name: "AgentTree",
    aliases: ["agenttree", "tree", "crew"],
    category: "agent",
    description: "A hierarchy of agents and sub-agents.",
    props: {
      agents: required(arr(obj(), 30, ["nodes", "items"])),
      title: str(120),
      compact: bool(),
    },
    children: false,
  },
  {
    name: "TaskProgress",
    aliases: ["taskprogress", "tasks", "checklist"],
    category: "agent",
    description: "A plan or checklist with progress.",
    props: {
      tasks: required(arr(obj(), 30, ["items"])),
      title: str(120),
      value: num(0, 100),
      showPercent: bool(),
    },
    children: false,
  },
  {
    name: "ExecutionTimeline",
    aliases: ["executiontimeline", "exec", "steps"],
    category: "agent",
    description: "Steps in an execution with status and timing.",
    props: {
      items: required(arr(obj(), 30, ["steps"])),
      title: str(120),
    },
    children: false,
  },
  {
    name: "ToolCall",
    aliases: ["toolcall", "tool"],
    category: "agent",
    description: "One tool invocation with arguments, status, and result.",
    props: {
      name: required(str(80)),
      status: oneOf([
        "running",
        "success",
        "error",
        "pending",
        "approved",
        "rejected",
      ]),
      summary: str(240),
      args: json(["input"]),
      result: json(["output"]),
      duration: str(24),
    },
    children: false,
  },
  {
    name: "ApprovalRequest",
    aliases: ["approvalrequest", "approval", "confirm"],
    category: "agent",
    description: "A decision request with approve and reject actions.",
    props: {
      title: required(str(160)),
      description: str(400),
      details: json(),
      approve: action(["onApprove"]),
      reject: action(["onReject"]),
      risk: oneOf(["low", "medium", "high"]),
      status: oneOf(["pending", "approved", "rejected"]),
      note: str(240),
    },
    children: false,
    actions: ["approve", "reject"],
  },
  {
    name: "Terminal",
    aliases: ["terminal", "console", "shell"],
    category: "agent",
    description: "Monospace terminal output.",
    props: {
      lines: required(arr(json(), 200, ["output", "content"])),
      title: str(120),
      prompt: str(120),
      cwd: str(240),
      status: oneOf(["idle", "running", "success", "error"]),
    },
    children: false,
  },
  {
    name: "ArtifactPreview",
    aliases: ["artifactpreview", "artifact"],
    category: "agent",
    description: "A compact artifact card with a preview.",
    props: {
      name: required(str(240, ["title", "path"])),
      kind: str(60, ["type"]),
      url: str(2_000, ["href"]),
      preview: text(20_000, ["content", "text"]),
      language: str(32),
      size: str(24),
      description: str(300),
    },
    children: false,
  },
  {
    name: "ThinkingSummary",
    aliases: ["thinkingsummary", "thinking", "reasoning"],
    category: "agent",
    description: "A short, collapsed summary of reasoning or investigation.",
    props: {
      text: required(text(8_000, ["summary", "content"])),
      title: str(120),
      durationMs: num(0, 3_600_000),
      steps: arr(str(240), 20),
      collapsed: bool(),
    },
    children: false,
  },
];

const BY_NAME = new Map<string, DuiComponentMeta>();
const BY_ALIAS = new Map<string, DuiComponentMeta>();

for (const component of COMPONENTS) {
  BY_NAME.set(component.name.toLowerCase(), component);
  BY_ALIAS.set(component.name.toLowerCase(), component);
  for (const alias of component.aliases) {
    BY_ALIAS.set(alias.toLowerCase(), component);
  }
}

export function resolveComponentName(value: string): string | null {
  return BY_ALIAS.get(value.trim().toLowerCase())?.name ?? null;
}

export function componentMeta(name: string): DuiComponentMeta | null {
  return BY_NAME.get(name.trim().toLowerCase()) ?? null;
}

export function isCoreComponent(name: string): boolean {
  return BY_NAME.has(name.trim().toLowerCase());
}

export function componentNames(): string[] {
  return COMPONENTS.map((component) => component.name);
}

export function componentCatalog(): string {
  const groups = new Map<DuiCategory, string[]>();
  for (const component of COMPONENTS) {
    const list = groups.get(component.category) ?? [];
    list.push(component.name);
    groups.set(component.category, list);
  }
  return [...groups.entries()]
    .map(([category, names]) => `${category}: ${names.join(" ")}`)
    .join(" · ");
}

export function schemaEntry(component: DuiComponentMeta): DuiSchemaEntry {
  const props: Record<string, string> = {};
  const requiredNames: string[] = [];
  for (const [name, spec] of Object.entries(component.props)) {
    props[spec.required ? `${name}*` : name] = typeLabel(spec);
    if (spec.required) requiredNames.push(name);
  }
  return {
    name: component.name,
    category: component.category,
    description: component.description,
    props,
    required: requiredNames,
    children: component.children,
    ...(component.actions?.length ? { actions: [...component.actions] } : {}),
  };
}

export function discoverComponents(names: string[]): {
  schemas: DuiSchemaEntry[];
  unknown: string[];
} {
  const schemas: DuiSchemaEntry[] = [];
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const raw of names.slice(0, 16)) {
    const meta =
      BY_ALIAS.get(raw.trim().toLowerCase()) ??
      BY_NAME.get(raw.trim().toLowerCase());
    if (!meta) {
      unknown.push(raw.slice(0, 60));
      continue;
    }
    if (seen.has(meta.name)) continue;
    seen.add(meta.name);
    schemas.push(schemaEntry(meta));
  }
  return { schemas, unknown };
}

/** Validates a prop map against a component contract. */
export function propSchemaFor(name: string) {
  return componentMeta(name)?.props ?? null;
}
