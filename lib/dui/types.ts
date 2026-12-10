/**
 * DUI (Dynamic UI) v2
 *
 * A compact, declarative interface protocol. Documents are data-only: no JSX,
 * no HTML, no executable code in the application context. The renderer is a
 * closed registry of components plus an optional sandboxed program runtime.
 */

export type DuiTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "muted";

export type DuiSpan = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type DuiTrend = "up" | "down" | "flat";

export type DuiLifecycle = "ephemeral" | "conversation" | "agent" | "global";

export type DuiScopeId =
  | "general"
  | "research"
  | "coding"
  | "infrastructure"
  | "planning";

export type DuiCategory =
  | "layout"
  | "data"
  | "interactive"
  | "content"
  | "agent";

export type DuiPropType =
  | "string"
  | "number"
  | "boolean"
  | "enum"
  | "array"
  | "object"
  | "action"
  | "any";

/** Compact prop contract used by both validation and discovery. */
export type DuiPropSpec = {
  type: DuiPropType;
  values?: readonly string[];
  items?: DuiPropSpec;
  min?: number;
  max?: number;
  maxLength?: number;
  aliases?: readonly string[];
  required?: boolean;
  description?: string;
};

export type DuiNode = {
  /** Stable identifier used by the patch protocol. */
  id: string;
  type?: string;
  /** Reference to a custom component definition. */
  use?: string;
  props: Record<string, unknown>;
  children: DuiNode[];
  span?: DuiSpan;
  /** Optional sub-agent attribution used when composing surfaces. */
  owner?: string;
};

export type DuiActionBase = {
  label?: string;
  confirm?: boolean | string;
  icon?: string;
  tone?: DuiTone;
};

export type DuiPromptAction = DuiActionBase & {
  do: "prompt";
  text: string;
};

export type DuiToolAction = DuiActionBase & {
  do: "tool";
  name: string;
  args?: Record<string, unknown>;
};

export type DuiLinkAction = DuiActionBase & {
  do: "link";
  href: string;
};

export type DuiCopyAction = DuiActionBase & {
  do: "copy";
  text: string;
};

export type DuiAction =
  | DuiPromptAction
  | DuiToolAction
  | DuiLinkAction
  | DuiCopyAction;

export type DuiActionMap = Record<string, DuiAction>;

export type DuiFormValue = string | number | boolean | string[] | null;

export type DuiComponentDefinition = {
  name: string;
  description?: string;
  /** Prop name -> contract. */
  props: Record<string, DuiPropSpec>;
  template?: DuiNode;
  mode: "declarative" | "program";
  /** Restricted source for program components. Executed in a sandboxed iframe. */
  code?: string;
  version: number;
  lifecycle?: DuiLifecycle;
  owner?: string;
};

export type DuiDocument = {
  version: "2";
  id: string;
  title?: string;
  subtitle?: string;
  description?: string;
  nodes: DuiNode[];
  data?: Record<string, unknown>;
  actions?: DuiActionMap;
  definitions?: Record<string, DuiComponentDefinition>;
  scope?: DuiScopeId;
  owner?: string;
  lifecycle?: DuiLifecycle;
  footer?: string;
};

export type DuiPatch =
  | { op: "create"; parent?: string; index?: number; node: DuiNode }
  | { op: "append"; id: string; node: DuiNode }
  | { op: "update"; id: string; props: Record<string, unknown> }
  | { op: "replace"; id: string; node: DuiNode }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; parent: string; index?: number }
  | { op: "set"; path: string; value: unknown };

export type DuiToolResult = {
  kind: "dui";
  op: "show" | "patch" | "compose";
  surfaceId: string;
  document?: DuiDocument;
  patch?: DuiPatch[];
  warnings?: string[];
  nodeCount?: number;
};

export type DuiSchemaEntry = {
  name: string;
  category: DuiCategory;
  description: string;
  props: Record<string, string>;
  required: string[];
  children: boolean;
  actions?: string[];
};

export type DuiSchemaResult = {
  kind: "dui-schema";
  schemas: DuiSchemaEntry[];
  names?: string[];
  hint?: string;
  warnings?: string[];
};

export type DuiDefinitionResult = {
  kind: "dui-definition";
  definition: DuiComponentDefinition;
  version: number;
  persisted: boolean;
  warnings?: string[];
};

export type DuiToolPayload = DuiToolResult | DuiSchemaResult | DuiDefinitionResult;

export type DuiSurfaceState = {
  id: string;
  document: DuiDocument;
  firstMessageId: string;
  firstPartId: string;
  warnings: string[];
  tokenEstimate: number;
};

export type DuiActionRequest = {
  surfaceId: string;
  actionId: string;
  action: DuiAction;
  values?: Record<string, DuiFormValue>;
  nodeId?: string;
};
