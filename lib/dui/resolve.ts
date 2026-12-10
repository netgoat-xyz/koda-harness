import type {
  DuiComponentDefinition,
  DuiDocument,
  DuiNode,
} from "@/lib/dui/types";
import { isRecord } from "@/lib/dui/schema";
import { scopeAllows } from "@/lib/dui/scopes";

const MAX_EXPAND_DEPTH = 8;

function definitionMap(
  document: DuiDocument,
  external: DuiComponentDefinition[] | undefined,
): Map<string, DuiComponentDefinition> {
  const map = new Map<string, DuiComponentDefinition>();
  for (const definition of external ?? []) {
    map.set(definition.name.toLowerCase(), definition);
  }
  for (const definition of Object.values(document.definitions ?? {})) {
    const existing = map.get(definition.name.toLowerCase());
    if (!existing || existing.version <= definition.version) {
      map.set(definition.name.toLowerCase(), definition);
    }
  }
  return map;
}

function findDefinition(
  map: Map<string, DuiComponentDefinition>,
  name: string,
): DuiComponentDefinition | null {
  return (
    map.get(name.toLowerCase()) ??
    [...map.values()].find(
      (entry) => entry.name.toLowerCase() === name.toLowerCase(),
    ) ??
    null
  );
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(stringify).join(", ");
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Replaces $prop references with the values passed at the usage site. */
function interpolate(value: unknown, props: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    const exact = /^\$([A-Za-z][A-Za-z0-9_]*)$/.exec(value);
    if (exact && exact[1] in props) return props[exact[1]];
    return value.replace(/\$([A-Za-z][A-Za-z0-9_]*)/g, (match, name: string) =>
      name in props ? stringify(props[name]) : match,
    );
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolate(item, props));
  }
  if (isRecord(value)) {
    if (typeof value.$prop === "string") {
      return value.$prop in props ? props[value.$prop] : undefined;
    }
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const next = interpolate(item, props);
      if (next !== undefined) output[key] = next;
    }
    return output;
  }
  return value;
}

/** Interpolates every node in a custom template with the usage props. */
function interpolateTemplateTree(
  node: DuiNode,
  props: Record<string, unknown>,
  idPrefix?: string,
): DuiNode {
  const id = idPrefix ?? node.id;
  return {
    ...node,
    id,
    props: (interpolate(node.props ?? {}, props) as Record<string, unknown>) ?? {},
    children: (node.children ?? []).map((child) =>
      interpolateTemplateTree(child, props, `${id}~${child.id}`),
    ),
  };
}

function fallbackNode(
  node: DuiNode,
  message: string,
): DuiNode {
  return {
    id: `${node.id}-fallback`,
    type: "Callout",
    props: {
      tone: "warning",
      title: node.use ? `${node.use} is unavailable` : "Component unavailable",
      text: message,
    },
    children: [],
    ...(node.span ? { span: node.span } : {}),
  };
}

function expand(
  node: DuiNode,
  definitions: Map<string, DuiComponentDefinition>,
  depth: number,
  stack: string[],
): DuiNode {
  if (!node.use) {
    return {
      ...node,
      children: (node.children ?? []).map((child) =>
        expand(child, definitions, depth, stack),
      ),
    };
  }

  if (depth >= MAX_EXPAND_DEPTH) {
    return fallbackNode(node, "This component nests too deeply to display.");
  }
  const definition = findDefinition(definitions, node.use);
  if (!definition) {
    return fallbackNode(
      node,
      "Its definition is not part of this conversation or the component library.",
    );
  }
  if (definition.mode === "program") {
    // The sandbox renderer consumes the definition and props directly.
    return {
      ...node,
      children: (node.children ?? []).map((child) =>
        expand(child, definitions, depth + 1, stack),
      ),
    };
  }
  if (!definition.template) {
    return fallbackNode(node, "This component has no template.");
  }
  if (stack.includes(definition.name.toLowerCase())) {
    return fallbackNode(node, "This component references itself.");
  }

  const template = definition.template;
  const usageId = node.id || "ui";
  const prefix = `${usageId}~${template.id || "root"}`.slice(0, 100);
  const interpolated = interpolateTemplateTree(template, node.props ?? {}, prefix);
  const expanded = expand(
    interpolated,
    definitions,
    depth + 1,
    [...stack, definition.name.toLowerCase()],
  );

  return {
    ...expanded,
    ...(node.span ? { span: node.span } : expanded.span ? { span: expanded.span } : {}),
    ...(node.owner ? { owner: node.owner } : expanded.owner ? { owner: expanded.owner } : {}),
    children: [
      ...(expanded.children ?? []),
      ...(node.children ?? []).map((child) =>
        expand(child, definitions, depth + 1, stack),
      ),
    ],
  };
}

function filterScope(node: DuiNode, scope: DuiDocument["scope"]): DuiNode {
  if (!node.use && node.type && !scopeAllows(scope, node.type)) {
    return fallbackNode(node, "This component isn't available to this agent.");
  }
  return {
    ...node,
    children: (node.children ?? []).map((child) => filterScope(child, scope)),
  };
}

/**
 * Expands custom component references into core nodes before rendering.
 * Unknown definitions become a quiet inline warning rather than a crash.
 */
export function resolveDuiDocument(
  document: DuiDocument,
  externalDefinitions?: DuiComponentDefinition[],
): { document: DuiDocument; definitions: Map<string, DuiComponentDefinition> } {
  const definitions = definitionMap(document, externalDefinitions);
  return {
    document: {
      ...document,
      nodes: (document.nodes ?? []).map((node) =>
        filterScope(expand(node, definitions, 0, []), document.scope),
      ),
    },
    definitions,
  };
}

export function lookupData(data: Record<string, unknown> | undefined, path: string) {
  if (!data) return undefined;
  const parts = path.split(".").filter(Boolean);
  let cursor: unknown = data;
  for (const part of parts) {
    if (Array.isArray(cursor)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      cursor = cursor[index];
      continue;
    }
    if (!isRecord(cursor)) return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

/** Resolves `{"$":"data.path"}` (or `$data`) bindings in props. */
export function resolveBindings(
  value: unknown,
  data: Record<string, unknown> | undefined,
  depth = 0,
): unknown {
  if (depth > 6) return value;
  if (Array.isArray(value)) {
    return value.map((item) => resolveBindings(item, data, depth + 1));
  }
  if (!isRecord(value)) return value;
  const path =
    typeof value.$ === "string"
      ? value.$
      : typeof value.$data === "string"
        ? value.$data
        : null;
  if (path) {
    const found = lookupData(data, path);
    if (found !== undefined) return found;
    return value.or ?? value.fallback ?? "";
  }
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = resolveBindings(item, data, depth + 1);
  }
  return output;
}
