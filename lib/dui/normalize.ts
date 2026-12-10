import type {
  DuiAction,
  DuiActionMap,
  DuiComponentDefinition,
  DuiDocument,
  DuiFormValue,
  DuiLifecycle,
  DuiNode,
  DuiPatch,
  DuiPropSpec,
  DuiScopeId,
  DuiSpan,
} from "@/lib/dui/types";
import {
  coerceProps,
  isRecord,
  sanitizeJson,
  safeHref,
  typeLabel,
  type UnknownRecord,
} from "@/lib/dui/schema";
import {
  componentMeta,
  isCoreComponent,
  resolveComponentName,
} from "@/lib/dui/registry";
import { scopeAllows } from "@/lib/dui/scopes";

export const DUI_VERSION = "2" as const;
export const DUI_MAX_NODES = 140;
export const DUI_MAX_DEPTH = 6;
export const DUI_MAX_CHILDREN = 30;
export const DUI_MAX_ACTIONS = 24;
export const DUI_MAX_PATCHES = 32;
const MAX_TEXT = 20_000;
const MAX_DEFINITIONS = 24;

type MutableContext = {
  warnings: string[];
  usedIds: Set<string>;
  budget: { nodes: number };
  definitions: Map<string, DuiComponentDefinition>;
  actions: DuiActionMap;
  scope?: DuiScopeId;
  checkActions: boolean;
};

function record(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {};
}

function text(value: unknown, max = 400): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalText(value: unknown, max = 400): string | undefined {
  const result = text(value, max);
  return result || undefined;
}

function preserveText(value: unknown, max = MAX_TEXT): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function numberOr(value: unknown, fallback: number, min: number, max: number) {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function sanitizeId(value: unknown, fallback: string): string {
  const raw = text(value, 80)
    .replace(/[^\w:.-]+/g, "-")
    .replace(/^[-.:]+|[-.:]+$/g, "");
  return raw || fallback;
}

function surfaceId(value: unknown, fallback = "main"): string {
  const raw = text(value, 64)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return raw || fallback;
}

function uniqueId(candidate: string, used: Set<string>): string {
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let index = 2;
  while (used.has(`${candidate}-${index}`)) index += 1;
  const next = `${candidate}-${index}`;
  used.add(next);
  return next;
}

function addWarning(warnings: string[], message: string) {
  if (warnings.length < 18) warnings.push(message.slice(0, 240));
}

function spanOf(value: unknown): DuiSpan | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const numeric = Math.round(numberOr(value, 12, 1, 12));
  return numeric as DuiSpan;
}

function tone(value: unknown): string | undefined {
  return ["neutral", "info", "success", "warning", "danger", "muted"].includes(
    String(value),
  )
    ? String(value)
    : undefined;
}

function normalizeLifecycle(value: unknown): DuiLifecycle | undefined {
  return ["ephemeral", "conversation", "agent", "global"].includes(String(value))
    ? (String(value) as DuiLifecycle)
    : undefined;
}

function normalizeScope(value: unknown): DuiScopeId | undefined {
  return [
    "general",
    "research",
    "coding",
    "infrastructure",
    "planning",
  ].includes(String(value))
    ? (String(value) as DuiScopeId)
    : undefined;
}

function findDefinition(
  definitions: Map<string, DuiComponentDefinition>,
  name: string,
): DuiComponentDefinition | null {
  return (
    definitions.get(name) ??
    definitions.get(name.toLowerCase()) ??
    [...definitions.values()].find(
      (entry) => entry.name.toLowerCase() === name.toLowerCase(),
    ) ??
    null
  );
}

/* ----------------------------- definitions ------------------------------- */

function mapPropType(value: string): DuiPropSpec | null {
  const raw = value.trim().toLowerCase();
  const required = raw.endsWith("!");
  const name = required ? raw.slice(0, -1) : raw;
  switch (name) {
    case "string":
    case "str":
    case "text":
    case "date":
    case "select":
      return {
        type: "string",
        maxLength: name === "text" ? 16_000 : 400,
        ...(name === "text" ? { description: "preserve" } : {}),
        ...(required ? { required: true } : {}),
      };
    case "number":
    case "num":
      return {
        type: "number",
        min: -1_000_000_000,
        max: 1_000_000_000,
        ...(required ? { required: true } : {}),
      };
    case "boolean":
    case "bool":
      return { type: "boolean", ...(required ? { required: true } : {}) };
    case "action":
      return { type: "action", ...(required ? { required: true } : {}) };
    case "json":
    case "any":
      return { type: "any", ...(required ? { required: true } : {}) };
    default:
      return null;
  }
}

function normalizePropSpec(
  input: unknown,
  required: boolean,
): DuiPropSpec | null {
  if (typeof input === "string") {
    const spec = mapPropType(input);
    if (!spec) return null;
    return required ? { ...spec, required: true } : spec;
  }
  if (Array.isArray(input)) {
    const values = input
      .map((value) => text(value, 60))
      .filter(Boolean)
      .slice(0, 24);
    if (!values.length) return null;
    return { type: "enum", values, ...(required ? { required: true } : {}) };
  }
  if (!isRecord(input)) return null;

  const type = text(input.type, 20).toLowerCase();
  const maxLength = Number(input.maxLength ?? input.max);
  const min = Number(input.min);
  const max = Number(input.max);
  const aliases = Array.isArray(input.aliases)
    ? input.aliases.map((alias) => text(alias, 40)).filter(Boolean)
    : undefined;
  const description = optionalText(input.description, 100);

  if (type === "enum" || Array.isArray(input.values)) {
    const values = (Array.isArray(input.values) ? input.values : [])
      .map((value) => text(value, 60))
      .filter(Boolean)
      .slice(0, 24);
    if (!values.length) return null;
    return {
      type: "enum",
      values,
      ...(required || input.required === true ? { required: true } : {}),
      ...(aliases ? { aliases } : {}),
    };
  }
  if (type === "array") {
    const items = normalizePropSpec(input.items ?? "json", false) ?? {
      type: "any" as const,
    };
    return {
      type: "array",
      items,
      max: Number.isFinite(max) ? Math.min(120, Math.max(1, max)) : 24,
      ...(required || input.required === true ? { required: true } : {}),
      ...(aliases ? { aliases } : {}),
    };
  }
  const mapped =
    mapPropType(type || "string") ??
    (type === "object"
      ? ({ type: "object" } satisfies DuiPropSpec)
      : null);
  if (!mapped) return null;
  return {
    ...mapped,
    ...(required || input.required === true ? { required: true } : {}),
    ...(Number.isFinite(min) && mapped.type === "number" ? { min } : {}),
    ...(Number.isFinite(max) && mapped.type === "number" ? { max } : {}),
    ...(Number.isFinite(maxLength) && mapped.type === "string"
      ? { maxLength: Math.min(60_000, Math.max(1, maxLength)) }
      : {}),
    ...(aliases ? { aliases } : {}),
    ...(description ? { description } : {}),
  };
}

export type NormalizedDefinition = {
  definition: DuiComponentDefinition;
  rawTemplate?: unknown;
  warnings: string[];
};

/**
 * Normalizes a custom component definition. Declarative definitions keep their
 * compact template. Program definitions keep restricted source, which the
 * renderer executes only inside a sandboxed iframe.
 */
export function normalizeDuiDefinition(input: unknown): NormalizedDefinition {
  const raw = record(input);
  const warnings: string[] = [];
  const rawName = text(raw.component ?? raw.name ?? raw.type, 40);
  const name = rawName;
  if (!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(name)) {
    throw new Error(
      "A custom component needs a name such as DeploymentSummary (letters, numbers, underscore).",
    );
  }
  if (isCoreComponent(name)) {
    throw new Error(`"${name}" is already a built-in component. Pick another name.`);
  }

  const props: Record<string, DuiPropSpec> = {};
  const requiredFromList = new Set(
    list(raw.required)
      .map((item) => text(item, 40))
      .filter(Boolean),
  );
  const propSource = record(raw.props);
  for (const [key, value] of Object.entries(propSource).slice(0, 24)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) {
      addWarning(warnings, `Ignored invalid prop name "${key}".`);
      continue;
    }
    const spec = normalizePropSpec(value, requiredFromList.has(key));
    if (!spec) {
      addWarning(warnings, `Ignored unsupported type for prop "${key}".`);
      continue;
    }
    props[key] = spec;
  }

  const code = preserveText(raw.code, 16_000);
  const mode =
    raw.mode === "program" || (code && !raw.template) ? "program" : "declarative";
  const description = optionalText(raw.description, 240);
  const version = Math.round(numberOr(raw.version, 1, 1, 1_000_000));

  if (mode === "program") {
    if (!code.trim()) {
      throw new Error("A program component needs restricted component code.");
    }
    if (!/\breturn\b/.test(code)) {
      throw new Error(
        "Program component code must return a tree, for example: return h('div', null, props.title).",
      );
    }
    if (
      /\b(import|export|require|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|caches|postMessage|eval|Function|setTimeout|setInterval|queueMicrotask|importScripts)\b/.test(
        code,
      ) ||
      /\bdocument\s*\.\s*cookie\b/.test(code) ||
      /\b(window|parent|top|self|globalThis)\s*\./.test(code) ||
      /<\/script/i.test(code)
    ) {
      throw new Error(
        "Program components cannot use network, storage, timers, or escape the sandbox. Use h(), props, and emit().",
      );
    }
    const definition: DuiComponentDefinition = {
      name,
      mode: "program",
      props,
      code,
      version,
      ...(description ? { description } : {}),
    };
    return { definition, warnings };
  }

  if (!isRecord(raw.template)) {
    throw new Error("A declarative component needs a template.");
  }
  // The template is normalized in a second pass, once all definition contracts
  // are known. Keep a temporary empty tree for now.
  const definition: DuiComponentDefinition = {
    name,
    mode: "declarative",
    props,
    version,
    ...(description ? { description } : {}),
  };
  return { definition, rawTemplate: raw.template, warnings };
}

type DefinitionDraft = {
  definition: DuiComponentDefinition;
  rawTemplate?: unknown;
  warnings: string[];
};

function definitionDrafts(
  input: unknown,
  warnings: string[],
): DefinitionDraft[] {
  const source = record(input);
  const raw = source.definitions ?? source.components ?? source.d;
  const entries: unknown[] = [];
  if (Array.isArray(raw)) {
    entries.push(...raw);
  } else if (isRecord(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      const item = record(value);
      entries.push({ component: key, ...item });
    }
  }
  const drafts: DefinitionDraft[] = [];
  for (const entry of entries.slice(0, MAX_DEFINITIONS)) {
    try {
      const normalized = normalizeDuiDefinition(entry);
      drafts.push({
        definition: normalized.definition,
        rawTemplate: normalized.rawTemplate,
        warnings: normalized.warnings,
      });
    } catch (cause) {
      addWarning(
        warnings,
        cause instanceof Error ? cause.message : "A component definition was invalid.",
      );
    }
  }
  return drafts;
}

function templateVariableWarnings(
  node: DuiNode,
  propNames: Set<string>,
  warnings: string[],
  depth = 0,
) {
  if (depth > 6) return;
  for (const [key, value] of Object.entries(node.props)) {
    if (
      typeof value === "string" &&
      /^\$[A-Za-z][A-Za-z0-9_]*$/.test(value) &&
      !propNames.has(value.slice(1))
    ) {
      addWarning(
        warnings,
        `Template prop "${key}" references undeclared $${value.slice(1)}.`,
      );
    }
    if (isRecord(value) && typeof value.$prop === "string") {
      if (!propNames.has(value.$prop)) {
        addWarning(
          warnings,
          `Template prop "${key}" references undeclared prop "${value.$prop}".`,
        );
      }
    }
  }
  for (const child of node.children ?? []) {
    templateVariableWarnings(child, propNames, warnings, depth + 1);
  }
}

function collectDefinitionUses(node: DuiNode, uses: Set<string>) {
  if (node.use) uses.add(node.use.toLowerCase());
  for (const child of node.children ?? []) collectDefinitionUses(child, uses);
}

function cycleWarnings(
  definitions: Map<string, DuiComponentDefinition>,
  warnings: string[],
) {
  const graph = new Map<string, Set<string>>();
  for (const [key, definition] of definitions) {
    const uses = new Set<string>();
    if (definition.template) collectDefinitionUses(definition.template, uses);
    graph.set(key, uses);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string, path: string[]) => {
    if (visiting.has(key)) {
      addWarning(
        warnings,
        `Custom components form a cycle: ${[...path, key].join(" → ")}.`,
      );
      return;
    }
    if (visited.has(key)) return;
    visiting.add(key);
    for (const next of graph.get(key) ?? []) {
      if (graph.has(next)) visit(next, [...path, key]);
    }
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of graph.keys()) visit(key, []);
}

/* -------------------------------- actions -------------------------------- */

function normalizeActions(input: unknown, warnings: string[]): DuiActionMap {
  const output: DuiActionMap = {};
  if (!input) return output;
  const entries: Array<{ id: string; raw: unknown }> = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      const raw = record(item);
      entries.push({ id: text(raw.id ?? raw.name, 60), raw: item });
    }
  } else if (isRecord(input)) {
    entries.push(
      ...Object.entries(input).map(([id, raw]) => ({ id, raw })),
    );
  }

  for (const { id: rawId, raw: value } of entries.slice(0, DUI_MAX_ACTIONS)) {
    const raw = record(value);
    const id = sanitizeId(rawId, `action-${Object.keys(output).length + 1}`);
    const doType = text(raw.do ?? raw.type, 20).toLowerCase();
    const label = optionalText(raw.label, 80);
    const confirmValue = raw.confirm;
    const confirm =
      typeof confirmValue === "string"
        ? confirmValue.slice(0, 200)
        : confirmValue === true
          ? true
          : undefined;
    const icon = optionalText(raw.icon, 24);
    const actionTone = tone(raw.tone);

    const base = {
      ...(label ? { label } : {}),
      ...(confirm ? { confirm } : {}),
      ...(icon ? { icon } : {}),
      ...(actionTone ? { tone: actionTone as DuiAction["tone"] } : {}),
    };

    if (doType === "link" || (!doType && raw.href)) {
      const href = safeHref(raw.href ?? raw.url);
      if (!href) {
        addWarning(warnings, `Action "${id}" has an unsafe link.`);
        continue;
      }
      output[id] = { do: "link", href, ...base };
      continue;
    }
    if (doType === "copy" || (!doType && raw.copy)) {
      const copyText = preserveText(raw.text ?? raw.value ?? raw.copy, 8_000);
      if (!copyText) {
        addWarning(warnings, `Action "${id}" has nothing to copy.`);
        continue;
      }
      output[id] = { do: "copy", text: copyText, ...base };
      continue;
    }
    if (doType === "tool" || (!doType && raw.name)) {
      const name = text(raw.name, 80);
      if (!/^[a-z][a-z0-9_]{1,60}$/.test(name)) {
        addWarning(warnings, `Action "${id}" has an invalid tool name.`);
        continue;
      }
      const args = record(raw.args ?? raw.input ?? raw.arguments);
      output[id] = {
        do: "tool",
        name,
        args: (sanitizeJson(args) as UnknownRecord) ?? {},
        ...base,
      };
      continue;
    }
    const prompt = preserveText(
      raw.text ?? raw.prompt ?? raw.message ?? raw.value,
      4_000,
    );
    if (!prompt.trim()) {
      addWarning(warnings, `Action "${id}" has no prompt.`);
      continue;
    }
    output[id] = { do: "prompt", text: prompt, ...base };
  }
  return output;
}

/* --------------------------------- nodes --------------------------------- */

type NodeContext = MutableContext & {
  parentPath: string;
};

function normalizeNode(
  input: unknown,
  ctx: NodeContext,
  index: number,
  depth: number,
): DuiNode | null {
  if (ctx.budget.nodes >= DUI_MAX_NODES) {
    addWarning(ctx.warnings, `Only the first ${DUI_MAX_NODES} components were kept.`);
    return null;
  }
  if (depth > DUI_MAX_DEPTH) {
    addWarning(ctx.warnings, "Some components were nested too deeply.");
    return null;
  }
  if (!isRecord(input)) return null;

  ctx.budget.nodes += 1;
  const item = input;
  const path = `${ctx.parentPath}-${index + 1}`;
  const explicitUse = text(item.use ?? item.ref, 48);
  const type = text(item.type ?? item.t, 40);
  if (!type && !explicitUse) return null;

  let coreName: string | null = null;
  let customName: string | undefined;
  let customDefinition: DuiComponentDefinition | null = null;

  if (explicitUse) {
    customName = explicitUse;
    customDefinition = findDefinition(ctx.definitions, explicitUse);
  } else {
    coreName = resolveComponentName(type);
    if (!coreName) {
      customDefinition = findDefinition(ctx.definitions, type);
      if (customDefinition) customName = customDefinition.name;
    }
  }

  if (!coreName && !customName) {
    addWarning(ctx.warnings, `Unknown component "${type || explicitUse}".`);
    return null;
  }
  if (coreName && !scopeAllows(ctx.scope, coreName)) {
    addWarning(
      ctx.warnings,
      `${coreName} is not available to this agent scope.`,
    );
    return null;
  }
  if (!coreName && !customDefinition) {
    // The definition may live in the conversation or agent library.
    if (!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(customName ?? "")) {
      addWarning(ctx.warnings, `Unknown component "${customName}".`);
      return null;
    }
  }

  const meta = coreName ? componentMeta(coreName) : null;
  const propsSource =
    item.props ?? item.p ??
    Object.fromEntries(
      Object.entries(item).filter(
        ([key]) =>
          ![
            "id",
            "k",
            "key",
            "type",
            "t",
            "use",
            "ref",
            "props",
            "p",
            "children",
            "c",
            "span",
            "owner",
          ].includes(key) && !key.startsWith("_"),
      ),
    );

  const schema = meta?.props ?? customDefinition?.props ?? null;
  const coerced = schema
    ? coerceProps(propsSource, schema, coreName ?? customName ?? "Component", {
        warnUnknown: true,
      })
    : {
        props: (sanitizeJson(propsSource) as UnknownRecord) ?? {},
        warnings: [],
      };
  for (const warning of coerced.warnings) {
    addWarning(ctx.warnings, `${path}: ${warning}`);
  }

  if (ctx.checkActions) {
    for (const [key, value] of Object.entries(coerced.props)) {
      if (typeof value === "string" && !ctx.actions[value]) {
        const spec = schema?.[key];
        if (spec?.type === "action") {
          addWarning(ctx.warnings, `${path}: action "${value}" is not declared.`);
        }
      }
    }
  }

  const id = uniqueId(sanitizeId(item.id ?? item.k ?? item.key, path), ctx.usedIds);
  const rawChildren = list(item.children ?? item.c);
  const children: DuiNode[] = [];
  if (rawChildren.length) {
    if (meta && !meta.children) {
      addWarning(ctx.warnings, `${meta.name} does not take child components.`);
    } else {
      for (let childIndex = 0; childIndex < rawChildren.length; childIndex += 1) {
        if (childIndex >= DUI_MAX_CHILDREN) {
          addWarning(ctx.warnings, `${path}: extra children were dropped.`);
          break;
        }
        const child = normalizeNode(
          rawChildren[childIndex],
          { ...ctx, parentPath: id },
          childIndex,
          depth + 1,
        );
        if (child) children.push(child);
      }
    }
  }

  const span = spanOf(item.span);
  const owner = optionalText(item.owner, 60);
  const node: DuiNode = {
    id,
    props: coerced.props,
    children,
    ...(coreName ? { type: coreName } : { use: customName }),
    ...(span ? { span } : {}),
    ...(owner ? { owner } : {}),
  };
  return node;
}

/* ------------------------------ normalization ---------------------------- */

export type NormalizedDui = {
  document: DuiDocument;
  warnings: string[];
};

export type NormalizeDuiOptions = {
  definitions?: DuiComponentDefinition[];
  scope?: DuiScopeId;
  surfaceId?: string;
};

export function normalizeDui(
  input: unknown,
  options: NormalizeDuiOptions = {},
): NormalizedDui {
  const root = record(input);
  const source = record(root.document ?? root.ui ?? root.doc ?? root);
  const warnings: string[] = [];
  const surface = surfaceId(
    root.surface ?? source.id ?? options.surfaceId,
    "main",
  );

  const drafts = definitionDrafts(source, warnings);
  const definitions = new Map<string, DuiComponentDefinition>();
  const externalNames = new Set<string>();
  for (const definition of options.definitions ?? []) {
    definitions.set(definition.name.toLowerCase(), definition);
    externalNames.add(definition.name.toLowerCase());
  }
  for (const draft of drafts) {
    draft.warnings.forEach((warning) => addWarning(warnings, warning));
    draft.warnings = [];
    definitions.set(draft.definition.name.toLowerCase(), draft.definition);
  }

  // Second pass: normalize declarative templates now that every contract is
  // known, including cross-references between custom components.
  for (const draft of drafts) {
    if (!draft.rawTemplate || draft.definition.mode !== "declarative") continue;
    const usedIds = new Set<string>();
    const template = normalizeNode(
      draft.rawTemplate,
      {
        warnings,
        usedIds,
        budget: { nodes: 0 },
        definitions,
        actions: {},
        scope: options.scope,
        checkActions: false,
        parentPath: draft.definition.name.toLowerCase(),
      },
      0,
      0,
    );
    if (!template) {
      addWarning(
        warnings,
        `Custom component "${draft.definition.name}" has no valid template.`,
      );
      definitions.delete(draft.definition.name.toLowerCase());
      continue;
    }
    const propNames = new Set(Object.keys(draft.definition.props));
    templateVariableWarnings(template, propNames, warnings);
    definitions.set(draft.definition.name.toLowerCase(), {
      ...draft.definition,
      template,
    });
  }

  cycleWarnings(definitions, warnings);

  const actions = normalizeActions(source.actions ?? source.a, warnings);
  const rawNodes = source.nodes ?? source.blocks ?? source.children;
  const nodesSource = Array.isArray(rawNodes)
    ? rawNodes
    : isRecord(rawNodes)
      ? Object.entries(rawNodes).map(([key, value]) =>
          isRecord(value) ? { id: key, ...value } : value,
        )
      : [];

  const usedIds = new Set<string>();
  const nodes: DuiNode[] = [];
  const budget = { nodes: 0 };
  const scope = options.scope ?? normalizeScope(source.scope);

  for (let index = 0; index < nodesSource.length; index += 1) {
    const node = normalizeNode(
      nodesSource[index],
      {
        warnings,
        usedIds,
        budget,
        definitions,
        actions,
        scope,
        checkActions: true,
        parentPath: surface,
      },
      index,
      0,
    );
    if (node) nodes.push(node);
  }

  if (!nodes.length) {
    throw new Error(
      "This interface needs at least one valid component. Start with Stack, Row, Grid, Card, Text, StatGroup, DataTable, Chart, or List.",
    );
  }

  const inlineDefinitions: Record<string, DuiComponentDefinition> = {};
  for (const draft of drafts) {
    const normalized = definitions.get(draft.definition.name.toLowerCase());
    if (normalized && !externalNames.has(normalized.name.toLowerCase())) {
      inlineDefinitions[normalized.name] = normalized;
    }
  }

  const dataSource = record(source.data ?? source.vars ?? source.values);
  const data = Object.keys(dataSource).length
    ? ((sanitizeJson(dataSource) as Record<string, unknown>) ?? {})
    : undefined;

  const lifecycle = normalizeLifecycle(source.lifecycle);
  const owner = optionalText(source.owner, 60);
  const title = optionalText(source.title, 180);
  const subtitle = optionalText(source.subtitle, 320);
  const description = optionalText(source.description, 400);
  const footer = optionalText(source.footer, 240);

  const document: DuiDocument = {
    version: DUI_VERSION,
    id: surface,
    nodes,
    ...(title ? { title } : {}),
    ...(subtitle ? { subtitle } : {}),
    ...(description ? { description } : {}),
    ...(data ? { data } : {}),
    ...(Object.keys(actions).length ? { actions } : {}),
    ...(Object.keys(inlineDefinitions).length
      ? { definitions: inlineDefinitions }
      : {}),
    ...(scope ? { scope } : {}),
    ...(owner ? { owner } : {}),
    ...(lifecycle ? { lifecycle } : {}),
    ...(footer ? { footer } : {}),
  };

  return { document, warnings };
}

/* --------------------------------- patch --------------------------------- */

export type NormalizedPatches = {
  patches: DuiPatch[];
  warnings: string[];
};

function patchId(value: unknown): string {
  return sanitizeId(value, "");
}

function normalizePatchNode(
  value: unknown,
  warnings: string[],
  parentPath: string,
): DuiNode | null {
  const usedIds = new Set<string>();
  return normalizeNode(
    value,
    {
      warnings,
      usedIds,
      budget: { nodes: 0 },
      definitions: new Map(),
      actions: {},
      checkActions: false,
      parentPath,
    },
    0,
    0,
  );
}

export function normalizeDuiPatches(input: unknown): NormalizedPatches {
  const root = record(input);
  const source = Array.isArray(input)
    ? input
    : list(root.patch ?? root.patches ?? root.ops ?? root.operations);
  const warnings: string[] = [];
  const patches: DuiPatch[] = [];

  for (let index = 0; index < source.length && index < DUI_MAX_PATCHES; index += 1) {
    const raw = record(source[index]);
    const op = text(raw.op ?? raw.o, 20).toLowerCase();
    const id = patchId(raw.id ?? raw.node ?? raw.target);
    if (op === "update") {
      if (!id) {
        addWarning(warnings, `Patch ${index + 1} needs an id.`);
        continue;
      }
      const props = record(raw.props ?? raw.p ?? raw.value);
      patches.push({
        op: "update",
        id,
        props: (sanitizeJson(props) as UnknownRecord) ?? {},
      });
      continue;
    }
    if (op === "set") {
      const path = text(raw.path ?? raw.key, 200);
      if (!path) {
        addWarning(warnings, `Patch ${index + 1} needs a path.`);
        continue;
      }
      patches.push({
        op: "set",
        path,
        value: sanitizeJson(raw.value ?? raw.v),
      });
      continue;
    }
    if (op === "remove" || op === "delete") {
      if (!id) {
        addWarning(warnings, `Patch ${index + 1} needs an id.`);
        continue;
      }
      patches.push({ op: "remove", id });
      continue;
    }
    if (op === "replace") {
      const node = normalizePatchNode(
        raw.node ?? raw.n,
        warnings,
        `patch-${index + 1}`,
      );
      if (!id || !node) {
        addWarning(warnings, `Patch ${index + 1} needs an id and a node.`);
        continue;
      }
      patches.push({ op: "replace", id, node });
      continue;
    }
    if (op === "append") {
      const node = normalizePatchNode(
        raw.node ?? raw.n,
        warnings,
        `patch-${index + 1}`,
      );
      if (!id || !node) {
        addWarning(warnings, `Patch ${index + 1} needs a parent id and a node.`);
        continue;
      }
      patches.push({ op: "append", id, node });
      continue;
    }
    if (op === "create" || op === "insert") {
      const node = normalizePatchNode(
        raw.node ?? raw.n,
        warnings,
        `patch-${index + 1}`,
      );
      if (!node) {
        addWarning(warnings, `Patch ${index + 1} needs a node.`);
        continue;
      }
      patches.push({
        op: "create",
        node,
        ...(raw.parent || raw.id ? { parent: patchId(raw.parent ?? raw.id) } : {}),
        ...(raw.index !== undefined
          ? { index: Math.round(numberOr(raw.index, 0, 0, 999)) }
          : {}),
      });
      continue;
    }
    if (op === "move") {
      if (!id) {
        addWarning(warnings, `Patch ${index + 1} needs an id.`);
        continue;
      }
      patches.push({
        op: "move",
        id,
        parent: patchId(raw.parent ?? raw.to),
        ...(raw.index !== undefined
          ? { index: Math.round(numberOr(raw.index, 0, 0, 999)) }
          : {}),
      });
      continue;
    }
    addWarning(warnings, `Unsupported patch operation "${op || "?"}".`);
  }

  return { patches, warnings };
}

function cloneNode(node: DuiNode): DuiNode {
  return {
    ...node,
    props: { ...(node.props ?? {}) },
    children: (node.children ?? []).map(cloneNode),
  };
}

function updateInTree(
  nodes: DuiNode[],
  id: string,
  updater: (node: DuiNode) => DuiNode | null,
): { nodes: DuiNode[]; changed: boolean } {
  let changed = false;
  const output: DuiNode[] = [];
  for (const node of nodes ?? []) {
    if (node.id === id) {
      changed = true;
      const next = updater(node);
      if (next) output.push(next);
      continue;
    }
    const childResult = updateInTree(node.children ?? [], id, updater);
    if (childResult.changed) {
      changed = true;
      output.push({ ...node, children: childResult.nodes });
    } else {
      output.push(node);
    }
  }
  return { nodes: changed ? output : nodes, changed };
}

function findNodeInTree(nodes: DuiNode[], id: string): DuiNode | null {
  for (const node of nodes ?? []) {
    if (node.id === id) return node;
    const found = findNodeInTree(node.children ?? [], id);
    if (found) return found;
  }
  return null;
}

function collectNodeIds(nodes: DuiNode[], ids = new Set<string>()): Set<string> {
  for (const node of nodes ?? []) {
    ids.add(node.id);
    collectNodeIds(node.children ?? [], ids);
  }
  return ids;
}

function appendInTree(
  nodes: DuiNode[],
  parentId: string,
  node: DuiNode,
  index?: number,
): { nodes: DuiNode[]; changed: boolean } {
  const parent = findNodeInTree(nodes, parentId);
  if (!parent) return { nodes, changed: false };
  const result = updateInTree(nodes, parentId, (current) => {
    const children = [...current.children];
    const target = index === undefined
      ? children.length
      : Math.min(children.length, Math.max(0, index));
    const existing = new Set<string>();
    collectNodeIds(children, existing);
    const nextNode = existing.has(node.id)
      ? remapNodeIds(node, `${parentId}-${existing.size + 1}`)
      : node;
    children.splice(target, 0, nextNode);
    return { ...current, children };
  });
  return result;
}

function remapNodeIds(node: DuiNode, prefix: string): DuiNode {
  const id = `${prefix}-${node.id}`.slice(0, 80);
  return {
    ...node,
    id,
    children: (node.children ?? []).map((child) => remapNodeIds(child, id)),
  };
}

function setValueAtPath(
  document: DuiDocument,
  path: string,
  value: unknown,
  warnings: string[],
): DuiDocument {
  const parts = path.split(".").filter(Boolean);
  if (!parts.length) return document;
  const rootKey = parts[0];

  if (rootKey === "data") {
    const data = { ...(document.data ?? {}) };
    if (parts.length === 1) {
      return {
        ...document,
        data: (sanitizeJson(value) as Record<string, unknown>) ?? {},
      };
    }
    let cursor: UnknownRecord = data;
    for (let index = 1; index < parts.length - 1; index += 1) {
      const key = parts[index];
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        addWarning(warnings, "Unsafe data path was ignored.");
        return document;
      }
      const existing = cursor[key];
      const next = isRecord(existing) ? { ...existing } : {};
      cursor[key] = next;
      cursor = next;
    }
    const leaf = parts[parts.length - 1];
    if (leaf === "__proto__" || leaf === "constructor" || leaf === "prototype") {
      addWarning(warnings, "Unsafe data path was ignored.");
      return document;
    }
    cursor[leaf] = sanitizeJson(value);
    return { ...document, data };
  }

  if (
    parts.length === 1 &&
    ["title", "subtitle", "description", "footer"].includes(rootKey)
  ) {
    const stringValue =
      typeof value === "string" ? value.slice(0, 400) : value == null ? "" : String(value);
    return { ...document, [rootKey]: stringValue || undefined };
  }

  addWarning(
    warnings,
    `Patch path "${path}" is not writable. Use data.* or title, subtitle, description, footer.`,
  );
  return document;
}

export function applyDuiPatches(
  document: DuiDocument,
  patches: DuiPatch[],
): { document: DuiDocument; warnings: string[] } {
  let nodes = Array.isArray(document.nodes) ? document.nodes : [];
  let data = document.data;
  let title = document.title;
  let subtitle = document.subtitle;
  let description = document.description;
  let footer = document.footer;
  const warnings: string[] = [];

  for (const patch of patches.slice(0, DUI_MAX_PATCHES)) {
    if (patch.op === "update") {
      const result = updateInTree(nodes, patch.id, (node) => ({
        ...node,
        props: { ...node.props, ...(sanitizeJson(patch.props) as UnknownRecord) },
      }));
      if (!result.changed) {
        addWarning(warnings, `No component "${patch.id}" to update.`);
      }
      nodes = result.nodes;
      continue;
    }
    if (patch.op === "replace") {
      const result = updateInTree(nodes, patch.id, () => ({
        ...cloneNode(patch.node),
        id: patch.node.id || patch.id,
      }));
      if (!result.changed) {
        addWarning(warnings, `No component "${patch.id}" to replace.`);
      }
      nodes = result.nodes;
      continue;
    }
    if (patch.op === "remove") {
      const result = updateInTree(nodes, patch.id, () => null);
      if (!result.changed) {
        addWarning(warnings, `No component "${patch.id}" to remove.`);
      }
      nodes = result.nodes;
      continue;
    }
    if (patch.op === "append") {
      if (patch.id === "root" || patch.id === document.id) {
        const existing = collectNodeIds(nodes);
        nodes = [
          ...nodes,
          existing.has(patch.node.id)
            ? remapNodeIds(patch.node, `node-${existing.size + 1}`)
            : cloneNode(patch.node),
        ];
        continue;
      }
      const result = appendInTree(nodes, patch.id, cloneNode(patch.node));
      if (!result.changed) {
        addWarning(warnings, `No parent "${patch.id}" to append to.`);
      }
      nodes = result.nodes;
      continue;
    }
    if (patch.op === "create") {
      const parent = patch.parent ?? "root";
      if (parent === "root" || parent === document.id) {
        const existing = collectNodeIds(nodes);
        const node = existing.has(patch.node.id)
          ? remapNodeIds(patch.node, `node-${existing.size + 1}`)
          : cloneNode(patch.node);
        const next = [...nodes];
        next.splice(
          patch.index === undefined ? next.length : Math.min(next.length, patch.index),
          0,
          node,
        );
        nodes = next;
      } else {
        const result = appendInTree(
          nodes,
          parent,
          cloneNode(patch.node),
          patch.index,
        );
        if (!result.changed) {
          addWarning(warnings, `No parent "${parent}" to create in.`);
        }
        nodes = result.nodes;
      }
      continue;
    }
    if (patch.op === "move") {
      const existing = findNodeInTree(nodes, patch.id);
      if (!existing) {
        addWarning(warnings, `No component "${patch.id}" to move.`);
        continue;
      }
      if (!patch.parent || patch.parent === patch.id) {
        addWarning(warnings, "A component cannot be moved into itself.");
        continue;
      }
      const target = findNodeInTree(nodes, patch.parent);
      if (!target) {
        addWarning(warnings, `No parent "${patch.parent}" to move into.`);
        continue;
      }
      const removed = updateInTree(nodes, patch.id, () => null);
      const result = appendInTree(
        removed.nodes,
        patch.parent,
        existing,
        patch.index,
      );
      if (!result.changed) {
        addWarning(warnings, "The component could not be moved.");
        nodes = removed.nodes;
      } else {
        nodes = result.nodes;
      }
      continue;
    }
    if (patch.op === "set") {
      const next = setValueAtPath(
        {
          ...document,
          nodes,
          data,
          ...(title ? { title } : {}),
          ...(subtitle ? { subtitle } : {}),
          ...(description ? { description } : {}),
          ...(footer ? { footer } : {}),
        },
        patch.path,
        patch.value,
        warnings,
      );
      nodes = next.nodes;
      data = next.data;
      title = next.title;
      subtitle = next.subtitle;
      description = next.description;
      footer = next.footer;
    }
  }

  return {
    document: {
      ...document,
      nodes,
      ...(data ? { data } : {}),
      ...(title ? { title } : {}),
      ...(subtitle ? { subtitle } : {}),
      ...(description ? { description } : {}),
      ...(footer ? { footer } : {}),
    },
    warnings,
  };
}

/* --------------------------------- merge --------------------------------- */

function nodeFingerprint(node: DuiNode): string {
  return JSON.stringify({
    type: node.type,
    use: node.use,
    props: node.props,
    span: node.span,
    children: (node.children ?? []).map(nodeFingerprint),
  });
}

function remapCollidingIds(
  node: DuiNode,
  used: Set<string>,
  prefix: string,
): DuiNode {
  let id = node.id;
  if (used.has(id)) {
    let index = 2;
    while (used.has(`${prefix}-${id}-${index}`)) index += 1;
    id = `${prefix}-${id}-${index}`.slice(0, 80);
  }
  used.add(id);
  return {
    ...node,
    id,
    children: (node.children ?? []).map((child) =>
      remapCollidingIds(child, used, id),
    ),
  };
}

export function mergeDuiDocuments(
  documents: DuiDocument[],
  options: {
    id?: string;
    title?: string;
    subtitle?: string;
    description?: string;
    footer?: string;
  } = {},
): { document: DuiDocument; warnings: string[] } {
  const warnings: string[] = [];
  if (!documents.length) throw new Error("Nothing to compose.");
  const first = documents[0];
  const nodes: DuiNode[] = [];
  const usedIds = new Set<string>();
  const fingerprints = new Set<string>();
  const data: Record<string, unknown> = {};
  const actions: DuiActionMap = {};
  const definitions: Record<string, DuiComponentDefinition> = {};
  const seenData = new Set<string>();

  for (const document of documents) {
    for (const [key, value] of Object.entries(document.data ?? {})) {
      if (seenData.has(key)) {
        addWarning(warnings, `Data key "${key}" already exists; kept the first value.`);
        continue;
      }
      seenData.add(key);
      data[key] = value;
    }
    for (const [key, value] of Object.entries(document.actions ?? {})) {
      if (actions[key]) {
        if (JSON.stringify(actions[key]) !== JSON.stringify(value)) {
          addWarning(warnings, `Action "${key}" already exists; kept the first one.`);
        }
        continue;
      }
      actions[key] = value;
    }
    for (const [key, value] of Object.entries(document.definitions ?? {})) {
      const existing = definitions[key];
      if (!existing || existing.version < value.version) {
        definitions[key] = value;
      }
    }
    for (const node of document.nodes) {
      const fingerprint = nodeFingerprint(node);
      if (fingerprints.has(fingerprint)) continue;
      fingerprints.add(fingerprint);
      nodes.push(
        remapCollidingIds(node, usedIds, surfaceId(document.id, "part")),
      );
    }
  }

  const title = options.title ?? first.title;
  const subtitle = options.subtitle ?? first.subtitle;
  const description = options.description ?? first.description;
  const footer = options.footer ?? first.footer;
  const id = surfaceId(options.id ?? "composed", "composed");
  return {
    document: {
      version: DUI_VERSION,
      id,
      nodes,
      ...(title ? { title } : {}),
      ...(subtitle ? { subtitle } : {}),
      ...(description ? { description } : {}),
      ...(Object.keys(data).length ? { data } : {}),
      ...(Object.keys(actions).length ? { actions } : {}),
      ...(Object.keys(definitions).length ? { definitions } : {}),
      ...(first.scope ? { scope: first.scope } : {}),
      ...(first.lifecycle ? { lifecycle: first.lifecycle } : {}),
      ...(footer ? { footer } : {}),
    },
    warnings,
  };
}

/* -------------------------------- metrics -------------------------------- */

export function estimateDuiTokens(input: unknown): number {
  try {
    return Math.max(1, Math.ceil(JSON.stringify(input).length / 4));
  } catch {
    return 0;
  }
}

export function compactDuiForModel(document: DuiDocument) {
  return {
    ok: true,
    surface: document.id,
    title: document.title,
    components: document.nodes.length,
    tokens: estimateDuiTokens(document),
  };
}

export function actionValue(
  value: unknown,
  values: Record<string, DuiFormValue> | undefined,
): unknown {
  if (typeof value === "string") {
    let output = value;
    for (const [key, item] of Object.entries(values ?? {})) {
      const textValue = Array.isArray(item) ? item.join(", ") : String(item ?? "");
      output = output.replaceAll(`{{${key}}}`, textValue);
      output = output.replaceAll(`{{${key.toLowerCase()}}}`, textValue);
    }
    return output;
  }
  if (Array.isArray(value)) {
    return value.map((item) => actionValue(item, values));
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        actionValue(item, values),
      ]),
    );
  }
  return value;
}

export function describeAction(action: DuiAction): string {
  switch (action.do) {
    case "prompt":
      return action.text;
    case "tool":
      return `${action.name}(${typeLabel({ type: "object" })})`;
    case "link":
      return action.href;
    case "copy":
      return action.text;
  }
}
