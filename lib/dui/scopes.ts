import type { DuiScopeId } from "@/lib/dui/types";
import { componentNames } from "@/lib/dui/registry";

const ALL = componentNames();
const SET = (names: string[]) => new Set(names);

const COMMON_LAYOUT = [
  "Stack",
  "Row",
  "Grid",
  "Container",
  "SplitPane",
  "Tabs",
  "Accordion",
  "Separator",
  "ScrollArea",
];
const COMMON_CONTENT = [
  "Markdown",
  "Text",
  "Callout",
  "Alert",
  "Avatar",
  "Image",
  "FilePreview",
  "Card",
  "List",
  "EmptyState",
];
const COMMON_DATA = [
  "Stat",
  "StatGroup",
  "DataTable",
  "KeyValue",
  "Progress",
  "Badge",
  "Timeline",
  "Chart",
  "CodeBlock",
  "JsonViewer",
];
const COMMON_INPUT = [
  "Button",
  "Input",
  "Textarea",
  "Select",
  "Checkbox",
  "Switch",
  "Slider",
  "DatePicker",
  "RadioGroup",
  "Form",
];

const SCOPES: Record<DuiScopeId, Set<string>> = {
  general: SET(ALL),
  research: SET([
    ...COMMON_LAYOUT,
    ...COMMON_DATA,
    ...COMMON_CONTENT,
    ...COMMON_INPUT,
    "AgentStatus",
    "AgentActivity",
    "TaskProgress",
    "ExecutionTimeline",
    "ThinkingSummary",
  ]),
  coding: SET([
    ...COMMON_LAYOUT,
    ...COMMON_DATA,
    ...COMMON_CONTENT,
    ...COMMON_INPUT,
    "AgentStatus",
    "AgentActivity",
    "AgentTree",
    "TaskProgress",
    "ExecutionTimeline",
    "ToolCall",
    "ApprovalRequest",
    "Terminal",
    "ArtifactPreview",
    "ThinkingSummary",
  ]),
  infrastructure: SET([
    ...COMMON_LAYOUT,
    ...COMMON_DATA,
    ...COMMON_CONTENT,
    ...COMMON_INPUT,
    "AgentStatus",
    "AgentActivity",
    "AgentTree",
    "TaskProgress",
    "ExecutionTimeline",
    "ToolCall",
    "ApprovalRequest",
    "Terminal",
    "ArtifactPreview",
    "ThinkingSummary",
  ]),
  planning: SET([
    ...COMMON_LAYOUT,
    ...COMMON_DATA,
    ...COMMON_CONTENT,
    ...COMMON_INPUT,
    "AgentStatus",
    "AgentActivity",
    "AgentTree",
    "TaskProgress",
    "ExecutionTimeline",
    "ApprovalRequest",
    "ThinkingSummary",
  ]),
};

export function scopeAllows(
  scope: DuiScopeId | undefined,
  component: string,
): boolean {
  if (!scope) return true;
  const set = SCOPES[scope] ?? SCOPES.general;
  return set.has(component);
}

export function scopeComponents(scope: DuiScopeId | undefined): string[] {
  if (!scope) return ALL;
  return [...(SCOPES[scope] ?? SCOPES.general)];
}

export function resolveUiScope(input: string | undefined | null): DuiScopeId {
  const value = (input ?? "").toLowerCase();
  if (!value) return "general";
  if (
    /research|scout|analyst|source|citation|investigat|brief|search/.test(value)
  ) {
    return "research";
  }
  if (
    /coding|engineer|developer|frontend|backend|programmer|patch|debug/.test(
      value,
    )
  ) {
    return "coding";
  }
  if (
    /infra|devops|ops|server|deploy|network|kubernetes|cloud|sre/.test(value)
  ) {
    return "infrastructure";
  }
  if (/plan|project|product|strategy|calendar|schedul|roadmap/.test(value)) {
    return "planning";
  }
  return "general";
}
