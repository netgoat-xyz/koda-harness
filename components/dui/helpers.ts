import type { DuiTone } from "@/lib/dui/types";
import { isRecord } from "@/lib/dui/schema";
import { cn } from "@/lib/utils";

export function asText(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

export function asNumber(value: unknown, fallback = 0): number {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function asBool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0) return false;
  return fallback;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === "") return [];
  return [value];
}

export function asTone(value: unknown): DuiTone {
  return ["neutral", "info", "success", "warning", "danger", "muted"].includes(
    String(value),
  )
    ? (String(value) as DuiTone)
    : "neutral";
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(displayValue).join(", ");
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function toneTextClass(tone: DuiTone | string | undefined) {
  switch (tone) {
    case "info":
      return "text-info-foreground";
    case "success":
      return "text-success-foreground";
    case "warning":
      return "text-warning-foreground";
    case "danger":
      return "text-destructive-foreground";
    case "muted":
      return "text-muted-foreground";
    default:
      return "text-foreground";
  }
}

export function toneDotClass(tone: DuiTone | string | undefined) {
  switch (tone) {
    case "info":
      return "bg-info";
    case "success":
      return "bg-success";
    case "warning":
      return "bg-warning";
    case "danger":
      return "bg-destructive";
    case "muted":
      return "bg-muted-foreground";
    default:
      return "bg-muted-foreground";
  }
}

export function badgeVariant(tone: DuiTone | string | undefined) {
  switch (tone) {
    case "info":
      return "info" as const;
    case "success":
      return "success" as const;
    case "warning":
      return "warning" as const;
    case "danger":
      return "error" as const;
    case "muted":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

export function alertVariant(tone: DuiTone | string | undefined) {
  switch (tone) {
    case "info":
      return "info" as const;
    case "success":
      return "success" as const;
    case "warning":
      return "warning" as const;
    case "danger":
      return "error" as const;
    default:
      return "default" as const;
  }
}

export function gapClass(gap: unknown) {
  const value = Math.round(asNumber(gap, 3));
  const map: Record<number, string> = {
    0: "gap-0",
    1: "gap-1",
    2: "gap-2",
    3: "gap-3",
    4: "gap-4",
    5: "gap-5",
    6: "gap-6",
    7: "gap-7",
    8: "gap-8",
  };
  return map[value] ?? "gap-3";
}

export function rowJustify(value: unknown) {
  switch (value) {
    case "center":
      return "justify-center";
    case "end":
      return "justify-end";
    case "between":
      return "justify-between";
    default:
      return "justify-start";
  }
}

export function rowAlign(value: unknown) {
  switch (value) {
    case "center":
      return "items-center";
    case "end":
      return "items-end";
    case "baseline":
      return "items-baseline";
    case "stretch":
      return "items-stretch";
    default:
      return "items-start";
  }
}

export function stackAlign(value: unknown) {
  switch (value) {
    case "center":
      return "items-center";
    case "end":
      return "items-end";
    case "stretch":
      return "items-stretch";
    default:
      return "items-start";
  }
}

export function textSizeClass(value: unknown) {
  switch (value) {
    case "xs":
      return "text-[11px]";
    case "sm":
      return "text-[12.5px]";
    case "lg":
      return "text-[16px]";
    default:
      return "text-[14px]";
  }
}

export function textWeightClass(value: unknown) {
  switch (value) {
    case "medium":
      return "font-medium";
    case "semibold":
      return "font-semibold";
    default:
      return "font-normal";
  }
}

export function surfaceWidth(value: unknown) {
  switch (value) {
    case "sm":
      return "max-w-xl";
    case "md":
      return "max-w-3xl";
    case "lg":
      return "max-w-5xl";
    default:
      return "max-w-none";
  }
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const numeric = asNumber(value, fallback);
  return Math.min(max, Math.max(min, numeric));
}

export function itemKey(item: unknown, index: number) {
  const record = asRecord(item);
  const id = record.id ?? record.key ?? record.name ?? record.label;
  return `${
    typeof id === "string" || typeof id === "number" ? String(id) : "item"
  }-${index}`;
}

export function subtleCard(className?: string) {
  return cn(
    "rounded-xl border border-border/60 bg-card/35 not-dark:bg-clip-padding",
    className,
  );
}
