import type { DuiPropSpec } from "@/lib/dui/types";

/** Small helpers for the component registry. */
export const str = (
  maxLength = 400,
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "string", maxLength, aliases, ...extra });

export const text = (
  maxLength = 16_000,
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({
  type: "string",
  maxLength,
  aliases,
  // Do not trim code, markdown, and other whitespace-sensitive content.
  description: "preserve",
  ...extra,
});

export const num = (
  min: number,
  max: number,
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "number", min, max, aliases, ...extra });

export const bool = (
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "boolean", aliases, ...extra });

export const oneOf = (
  values: readonly string[],
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "enum", values, aliases, ...extra });

export const arr = (
  items: DuiPropSpec,
  maxItems = 24,
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({
  type: "array",
  items,
  max: maxItems,
  aliases,
  ...extra,
});

export const obj = (
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "object", aliases, ...extra });

export const json = (
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "any", aliases, ...extra });

export const action = (
  aliases?: readonly string[],
  extra?: Partial<DuiPropSpec>,
): DuiPropSpec => ({ type: "action", aliases, ...extra });

export const required = (spec: DuiPropSpec): DuiPropSpec => ({
  ...spec,
  required: true,
});

export const tone = oneOf(
  ["neutral", "info", "success", "warning", "danger", "muted"],
  ["variant", "color"],
);

const MAX_JSON_DEPTH = 5;
const MAX_JSON_KEYS = 80;
const MAX_JSON_ITEMS = 120;
const MAX_JSON_STRING = 12_000;

export type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isBinding(value: unknown): value is { $: string } {
  return isRecord(value) && typeof value.$ === "string";
}

function cleanString(value: string, max: number, preserve: boolean) {
  return (preserve ? value : value.trim()).slice(0, max);
}

function cleanKey(key: string) {
  return key.replace(/[^\w.-]/g, "_").slice(0, 80);
}

/** Sanitizes arbitrary JSON-like data. Never retains functions or prototypes. */
export function sanitizeJson(
  input: unknown,
  depth = 0,
  preserve = false,
): unknown {
  if (input === null || typeof input === "boolean") return input;
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : undefined;
  }
  if (typeof input === "string") {
    return cleanString(input, MAX_JSON_STRING, preserve);
  }
  if (depth >= MAX_JSON_DEPTH) return undefined;
  if (Array.isArray(input)) {
    return input
      .slice(0, MAX_JSON_ITEMS)
      .map((item) => sanitizeJson(item, depth + 1, preserve))
      .filter((item) => item !== undefined);
  }
  if (!isRecord(input)) return undefined;
  const output: UnknownRecord = {};
  for (const [key, value] of Object.entries(input).slice(0, MAX_JSON_KEYS)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    const next = sanitizeJson(value, depth + 1, preserve);
    if (next !== undefined) output[cleanKey(key)] = next;
  }
  return output;
}

export function coerceValue(
  value: unknown,
  spec: DuiPropSpec,
): unknown | undefined {
  if (isBinding(value)) return value;
  // Custom component templates keep $prop / {"$prop":"name"} references until
  // the usage site is expanded. They are typed at render time.
  if (isRecord(value) && typeof value.$prop === "string") return value;
  if (
    typeof value === "string" &&
    /^\$[A-Za-z][A-Za-z0-9_]*$/.test(value)
  ) {
    return value;
  }
  switch (spec.type) {
    case "string": {
      if (typeof value === "number" && Number.isFinite(value)) {
        return String(value);
      }
      if (typeof value !== "string") return undefined;
      const preserve = spec.description === "preserve";
      return cleanString(value, spec.maxLength ?? 400, preserve);
    }
    case "number": {
      const numeric =
        typeof value === "number"
          ? value
          : typeof value === "string" && value.trim()
            ? Number.parseFloat(value)
            : Number.NaN;
      if (!Number.isFinite(numeric)) return undefined;
      const min = spec.min ?? -Number.MAX_SAFE_INTEGER;
      const max = spec.max ?? Number.MAX_SAFE_INTEGER;
      return Math.min(max, Math.max(min, numeric));
    }
    case "boolean": {
      if (typeof value === "boolean") return value;
      if (value === "true" || value === 1) return true;
      if (value === "false" || value === 0) return false;
      return undefined;
    }
    case "enum": {
      if (typeof value !== "string") return undefined;
      const normalized = value.toLowerCase();
      const direct = spec.values?.find(
        (candidate) => candidate.toLowerCase() === normalized,
      );
      if (direct) return direct;
      // Models often use plain color names for semantic tones.
      if (spec.values?.includes("success") && spec.values.includes("danger")) {
        const alias: Record<string, string> = {
          green: "success",
          emerald: "success",
          red: "danger",
          rose: "danger",
          blue: "info",
          sky: "info",
          yellow: "warning",
          amber: "warning",
          orange: "warning",
          gray: "muted",
          grey: "muted",
          neutral: "neutral",
        };
        if (alias[normalized] && spec.values.includes(alias[normalized])) {
          return alias[normalized];
        }
      }
      return undefined;
    }
    case "array": {
      if (!Array.isArray(value)) return undefined;
      const items = value
        .slice(0, spec.max ?? 24)
        .map((item) =>
          spec.items ? coerceValue(item, spec.items) : sanitizeJson(item),
        )
        .filter((item) => item !== undefined);
      return items;
    }
    case "object":
      return isRecord(value) ? sanitizeJson(value) : undefined;
    case "action": {
      if (typeof value !== "string") return undefined;
      const id = value.trim().slice(0, 80);
      return /^[A-Za-z0-9_:.-]+$/.test(id) ? id : undefined;
    }
    case "any":
    default:
      return sanitizeJson(value);
  }
}

export type CoerceResult = {
  props: Record<string, unknown>;
  warnings: string[];
};

/**
 * Applies aliases, types, and bounds. Unknown props are dropped so malformed
 * model output stays small and cannot smuggle unexpected renderer inputs.
 */
export function coerceProps(
  raw: unknown,
  schema: Record<string, DuiPropSpec>,
  component: string,
  options: { warnUnknown?: boolean } = {},
): CoerceResult {
  const input = isRecord(raw) ? raw : {};
  const props: Record<string, unknown> = {};
  const warnings: string[] = [];
  const used = new Set<string>();

  for (const [canonical, spec] of Object.entries(schema)) {
    let key = canonical;
    if (!(key in input)) {
      const alias = spec.aliases?.find((candidate) => candidate in input);
      if (alias) key = alias;
    }
    if (key in input) {
      const value = coerceValue(input[key], spec);
      if (value !== undefined) {
        props[canonical] = value;
        used.add(key);
      } else if (input[key] !== undefined && input[key] !== null) {
        warnings.push(`Ignored an invalid "${canonical}" value on ${component}.`);
      }
    } else if (spec.required) {
      warnings.push(`${component} is missing "${canonical}".`);
    }
  }

  if (options.warnUnknown) {
    for (const key of Object.keys(input)) {
      if (!used.has(key) && warnings.length < 24) {
        warnings.push(`Ignored unused prop "${key}" on ${component}.`);
      }
    }
  }

  return { props, warnings };
}

export function typeLabel(spec: DuiPropSpec): string {
  switch (spec.type) {
    case "enum":
      return (spec.values ?? []).join("|");
    case "array":
      return `${spec.items ? typeLabel(spec.items) : "json"}[]`;
    case "action":
      return "actionId";
    case "any":
      return "json";
    case "object":
      return "object";
    default:
      return spec.type;
  }
}

export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const href = value.trim().slice(0, 2_048);
  if (!href) return undefined;
  try {
    const parsed = new URL(href, "https://dui.local");
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (parsed.protocol === "mailto:") return href;
    return undefined;
  } catch {
    return undefined;
  }
}

export function safeSrc(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const src = value.trim().slice(0, 4_000);
  if (!src) return undefined;
  if (src.startsWith("data:image/")) return src;
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}
