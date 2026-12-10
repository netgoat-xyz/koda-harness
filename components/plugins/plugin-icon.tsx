"use client";

import {
  Atom,
  Bot,
  Boxes,
  Brain,
  Building2,
  Clapperboard,
  Cloud,
  Compass,
  Component,
  Container,
  Download,
  Droplets,
  FileText,
  FlaskConical,
  Gauge,
  Gem,
  GraduationCap,
  Layers,
  LayoutTemplate,
  Network,
  NotebookPen,
  Package,
  Palette,
  Plug,
  Rocket,
  Route,
  ScanSearch,
  Scissors,
  Server,
  Shapes,
  ShieldCheck,
  Sparkles,
  Terminal,
  Triangle,
  Trophy,
  Wand2,
  Waves,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { createElement } from "react";
import { BrandIcon, hasBrandIcon } from "@/components/brand-icon";
import { CategoryGlyph } from "@/components/marketplace/catalog-card";
import type { SkillIndexEntry } from "@/lib/skills/types";
import type { McpServer } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Real icons for every plugin. Skills resolve to a brand mark or a
 * domain-aware glyph; MCP servers resolve to a brand mark (explicit slug,
 * then name inference) or a category glyph. Each renders in a tinted tile so
 * the library reads as a set of recognizable capabilities, not anonymous rows.
 */

export type ToneKey =
  | "blue"
  | "violet"
  | "emerald"
  | "amber"
  | "rose"
  | "cyan"
  | "pink"
  | "orange"
  | "indigo"
  | "teal"
  | "sky"
  | "red"
  | "fuchsia"
  | "slate"
  | "neutral";

const TONES: Record<ToneKey, string> = {
  blue: "border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-300",
  violet:
    "border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-300",
  emerald:
    "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  amber:
    "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300",
  rose: "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300",
  cyan: "border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300",
  pink: "border-pink-500/25 bg-pink-500/10 text-pink-600 dark:text-pink-300",
  orange:
    "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-300",
  indigo:
    "border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300",
  teal: "border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-300",
  sky: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  red: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-300",
  fuchsia:
    "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300",
  slate:
    "border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300",
  neutral: "border-border/60 bg-muted/50 text-foreground dark:bg-white/[0.04]",
};

const BRAND_SURFACE =
  "border-border/60 bg-muted/40 text-foreground dark:bg-white/[0.035]";

export type PluginIcon =
  | { kind: "brand"; slug: string }
  | { kind: "glyph"; icon: LucideIcon; tone: ToneKey; category?: string };

/* ------------------------------- skills ---------------------------------- */

/** Skills whose name maps straight onto a real brand mark. */
function skillBrandSlug(name: string): string | null {
  const n = name.toLowerCase();
  if (n.startsWith("cloudflare")) return "cloudflare";
  if (n.startsWith("figma")) return "figma";
  if (n.startsWith("huggingface")) return "huggingface";
  if (n.startsWith("vercel")) return "vercel";
  return null;
}

/** Ordered, name-based domain rules. First match wins. */
const SKILL_RULES: Array<{ test: RegExp; icon: LucideIcon; tone: ToneKey }> = [
  { test: /^(better-auth|create-auth|two-factor|email-and-password|nextjs-authentication)/, icon: ShieldCheck, tone: "red" },
  { test: /turnstile/, icon: Bot, tone: "amber" },
  { test: /wrangler|cf-cli/, icon: Terminal, tone: "orange" },
  { test: /workers|durable-objects|agents-sdk|gateway/, icon: Server, tone: "orange" },
  { test: /basin|^k2$/, icon: Waves, tone: "cyan" },
  { test: /sandbox/, icon: Container, tone: "slate" },
  { test: /nextjs-app-router/, icon: Route, tone: "neutral" },
  { test: /nextjs-data-fetching/, icon: Download, tone: "neutral" },
  { test: /nextjs-deployment/, icon: Rocket, tone: "neutral" },
  { test: /nextjs-performance|web-perf/, icon: Gauge, tone: "emerald" },
  { test: /nextjs-code-review|react-code-review/, icon: ScanSearch, tone: "cyan" },
  { test: /nextjs-on-cloudflare/, icon: Cloud, tone: "orange" },
  { test: /nextjs/, icon: Triangle, tone: "neutral" },
  { test: /react/, icon: Atom, tone: "cyan" },
  { test: /obsidian-bases/, icon: LayoutTemplate, tone: "violet" },
  { test: /obsidian-cli/, icon: Terminal, tone: "violet" },
  { test: /obsidian/, icon: Gem, tone: "violet" },
  { test: /jupyter/, icon: NotebookPen, tone: "orange" },
  { test: /marimo/, icon: FlaskConical, tone: "emerald" },
  { test: /kaggle/, icon: Trophy, tone: "cyan" },
  { test: /awwwards/, icon: Trophy, tone: "amber" },
  { test: /brag/, icon: Clapperboard, tone: "rose" },
  { test: /transitions/, icon: Wand2, tone: "fuchsia" },
  { test: /glisse/, icon: Droplets, tone: "sky" },
  { test: /coss|shadcn/, icon: Component, tone: "violet" },
  { test: /better-ui|ui-taste|frontend-design|emil-design|web-design-guidelines/, icon: Palette, tone: "pink" },
  { test: /anatomy/, icon: Shapes, tone: "violet" },
  { test: /json-canvas/, icon: LayoutTemplate, tone: "violet" },
  { test: /domain-modeling/, icon: Network, tone: "indigo" },
  { test: /clean-architecture/, icon: Layers, tone: "indigo" },
  { test: /organization/, icon: Building2, tone: "indigo" },
  { test: /memory/, icon: Brain, tone: "violet" },
  { test: /chunking/, icon: Scissors, tone: "cyan" },
  { test: /find-skills/, icon: Compass, tone: "cyan" },
  { test: /learn/, icon: GraduationCap, tone: "emerald" },
  { test: /defuddle|knap/, icon: FileText, tone: "slate" },
  { test: /elysia/, icon: Server, tone: "teal" },
  { test: /unsloth/, icon: Zap, tone: "emerald" },
  { test: /interfaces/, icon: LayoutTemplate, tone: "blue" },
];

const SOURCE_FALLBACK: Record<
  SkillIndexEntry["source"],
  { icon: LucideIcon; tone: ToneKey }
> = {
  builtin: { icon: Sparkles, tone: "blue" },
  app: { icon: Boxes, tone: "violet" },
  agent: { icon: Bot, tone: "cyan" },
  pack: { icon: Package, tone: "indigo" },
  machine: { icon: Terminal, tone: "slate" },
};

export function resolveSkillIcon(skill: SkillIndexEntry): PluginIcon {
  const brand = skillBrandSlug(skill.name);
  if (brand && hasBrandIcon(brand)) return { kind: "brand", slug: brand };

  const name = skill.name.toLowerCase();
  for (const rule of SKILL_RULES) {
    if (rule.test.test(name)) {
      return { kind: "glyph", icon: rule.icon, tone: rule.tone };
    }
  }

  const fallback = SOURCE_FALLBACK[skill.source] ?? SOURCE_FALLBACK.machine;
  return { kind: "glyph", icon: fallback.icon, tone: fallback.tone };
}

/* ------------------------------- servers --------------------------------- */

/** Infer a brand mark from a free-form server name when no slug was stored. */
const NAME_BRANDS: Array<[RegExp, string]> = [
  [/github/, "github"],
  [/hugging\s?face/, "huggingface"],
  [/cloudflare/, "cloudflare"],
  [/figma/, "figma"],
  [/notion/, "notion"],
  [/linear/, "linear"],
  [/slack/, "slack"],
  [/stripe/, "stripe"],
  [/sentry/, "sentry"],
  [/supabase/, "supabase"],
  [/vercel/, "vercel"],
  [/google/, "google"],
  [/microsoft|office|outlook|teams/, "microsoft"],
  [/mongodb|mongo/, "mongodb"],
  [/postgres/, "postgresql"],
  [/neon/, "neon"],
  [/airtable/, "airtable"],
  [/trello/, "trello"],
  [/eleven\s?labs/, "elevenlabs"],
  [/brave/, "brave"],
  [/atlassian|jira|confluence/, "atlassian"],
  [/puppeteer/, "puppeteer"],
  [/playwright/, "playwright"],
  [/mobbin/, "mobbin"],
  [/agentmail/, "agentmail"],
  [/agentphone/, "agentphone"],
  [/browserbase/, "browserbase"],
  [/filesystem/, "filesystem"],
  [/memory/, "memory"],
  [/sequential|thinking/, "sequential-thinking"],
  [/firecrawl/, "firecrawl"],
  [/exa/, "exa"],
  [/fetch/, "fetch"],
  [/git/, "git"],
];

export function resolveServerIcon(server: McpServer): PluginIcon {
  if (server.icon && hasBrandIcon(server.icon)) {
    return { kind: "brand", slug: server.icon };
  }
  const name = server.name.toLowerCase();
  for (const [pattern, slug] of NAME_BRANDS) {
    if (pattern.test(name) && hasBrandIcon(slug)) {
      return { kind: "brand", slug };
    }
  }
  // No brand: a category glyph keeps the tile meaningful instead of a generic plug.
  return { kind: "glyph", icon: Plug, tone: "neutral", category: server.category };
}

/* -------------------------------- tile ----------------------------------- */

export function PluginIconTile({
  icon,
  className,
  glyphClassName,
  dimmed = false,
}: {
  icon: PluginIcon;
  className?: string;
  glyphClassName?: string;
  dimmed?: boolean;
}) {
  const surface = icon.kind === "brand" ? BRAND_SURFACE : TONES[icon.tone];

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-lg border transition-[opacity,filter] duration-200",
        surface,
        dimmed && "opacity-55 saturate-[0.6]",
        className,
      )}
    >
      {icon.kind === "brand" ? (
        <BrandIcon className={cn("size-[55%]", glyphClassName)} slug={icon.slug} />
      ) : icon.category ? (
        <CategoryGlyph
          category={icon.category}
          className={cn("size-[55%]", glyphClassName)}
        />
      ) : (
        createElement(icon.icon, {
          "aria-hidden": true,
          className: cn("size-[55%]", glyphClassName),
        })
      )}
    </span>
  );
}

/** Small status dot used beside names and in the summary readout. */
export function StatusDot({
  tone,
  className,
}: {
  tone: "success" | "error" | "idle" | "info";
  className?: string;
}) {
  const color =
    tone === "success"
      ? "bg-success"
      : tone === "error"
        ? "bg-destructive"
        : tone === "info"
          ? "bg-info"
          : "bg-muted-foreground/40";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full",
        color,
        className,
      )}
    />
  );
}
