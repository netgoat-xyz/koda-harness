"use client";

import { createElement } from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  Check,
  Cloud,
  Code2,
  CreditCard,
  Database,
  Download,
  Globe2,
  KeyRound,
  MapPin,
  MessagesSquare,
  PenTool,
  Plug,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { AgentAvatarPreview } from "@/components/agent-avatar";
import { BrandIcon, hasBrandIcon } from "@/components/brand-icon";
import { Button } from "@/components/ui/button";
import type {
  MarketplaceAgentSummary,
  MarketplaceMcpSummary,
} from "@/lib/marketplace/types";
import { cn } from "@/lib/utils";

const CATEGORY_ICONS = {
  AI: Sparkles,
  Community: MessagesSquare,
  Data: Database,
  Design: PenTool,
  Engineering: Code2,
  Finance: CreditCard,
  Infrastructure: Cloud,
  Knowledge: BookOpen,
  Legal: BookOpen,
  Location: MapPin,
  Marketing: Sparkles,
  Operations: BriefcaseBusiness,
  Personal: BriefcaseBusiness,
  Productivity: BriefcaseBusiness,
  Quality: ShieldCheck,
  Research: Search,
  Search: Search,
  Security: ShieldCheck,
  Support: MessagesSquare,
  Utilities: Wrench,
  Web: Globe2,
} as const;

const CATEGORY_TONES: Record<string, string> = {
  AI: "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300",
  Community: "border-lime-500/25 bg-lime-500/10 text-lime-600 dark:text-lime-300",
  Data: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  Design: "border-pink-500/25 bg-pink-500/10 text-pink-600 dark:text-pink-300",
  Engineering: "border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-300",
  Finance: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300",
  Infrastructure: "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-300",
  Knowledge: "border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300",
  Location: "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300",
  Productivity: "border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-300",
  Research: "border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300",
  Search: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300",
  Security: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-300",
  Support: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  Utilities: "border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300",
  Web: "border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300",
};

function categoryIcon(category?: string) {
  return (
    CATEGORY_ICONS[category as keyof typeof CATEGORY_ICONS] ?? Plug
  );
}

export function CategoryGlyph({
  category,
  className,
}: {
  category?: string;
  className?: string;
}) {
  return createElement(categoryIcon(category), {
    "aria-hidden": true,
    className,
  });
}

function tone(category?: string) {
  return (
    CATEGORY_TONES[category ?? ""] ??
    "border-border/60 bg-muted/50 text-muted-foreground"
  );
}

function AuthBadge({ auth }: { auth?: "none" | "oauth" | "token" }) {
  const Icon =
    auth === "oauth" ? ShieldCheck : auth === "token" ? KeyRound : Plug;
  const label = auth === "oauth" ? "OAuth" : auth === "token" ? "API key" : "No setup";
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/65">
      {createElement(Icon, { "aria-hidden": true, className: "size-3" })}
      {label}
    </span>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border/50 bg-muted/30 px-1.5 py-px font-mono text-[9px] text-muted-foreground/75">
      {children}
    </span>
  );
}

export function FeaturedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-px font-mono text-[8.5px] uppercase tracking-[0.12em] text-amber-600 dark:text-amber-300">
      <Sparkles aria-hidden="true" className="size-2.5" />
      Featured
    </span>
  );
}

export function MarketplaceAgentCard({
  item,
  installed,
  onOpen,
}: {
  item: MarketplaceAgentSummary;
  installed: boolean;
  onOpen: () => void;
}) {
  return (
    <li className="group flex h-full flex-col rounded-2xl border border-border/60 bg-card/55 p-4 transition-[background-color,border-color,translate] duration-200 ease-[var(--ease-smooth-out)] hover:-translate-y-0.5 hover:border-border hover:bg-card motion-reduce:transition-none">
      <button
        className="flex flex-1 flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={onOpen}
        type="button"
      >
        <div className="flex items-start gap-3">
          <AgentAvatarPreview
            className="mt-0.5"
            color={item.color ?? "#8B5CF6"}
            shape={item.shape ?? "star"}
            size={44}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-[15px] font-semibold tracking-tight">{item.name}</p>
              {item.featured ? <FeaturedBadge /> : null}
            </div>
            <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/65">
              {item.role}
            </p>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
          {item.tagline}
        </p>
        {item.tags?.length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.tags.slice(0, 3).map((tag) => (
              <Tag key={tag}>{tag}</Tag>
            ))}
          </div>
        ) : null}
      </button>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
        <span className="font-mono text-[9px] uppercase tracking-[0.13em] text-muted-foreground/55">
          {item.category ?? "Agent"}
        </span>
        {installed ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
            <Check aria-hidden="true" className="size-3.5" />
            Installed
          </span>
        ) : (
          <Button onClick={onOpen} size="sm" type="button">
            <Download aria-hidden="true" />
            Install
          </Button>
        )}
      </div>
    </li>
  );
}

export function MarketplaceMcpCard({
  item,
  installed,
  onOpen,
}: {
  item: MarketplaceMcpSummary;
  installed: boolean;
  onOpen: () => void;
}) {
  const brand = hasBrandIcon(item.icon);
  return (
    <li className="group flex h-full flex-col rounded-2xl border border-border/60 bg-card/55 p-4 transition-[background-color,border-color,translate] duration-200 ease-[var(--ease-smooth-out)] hover:-translate-y-0.5 hover:border-border hover:bg-card motion-reduce:transition-none">
      <button
        className="flex flex-1 flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={onOpen}
        type="button"
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-xl border",
              brand
                ? "border-border/60 bg-muted/40 dark:bg-white/[0.035]"
                : tone(item.category),
            )}
          >
            {brand ? (
              <BrandIcon className="size-5" slug={item.icon} />
            ) : (
              <CategoryGlyph category={item.category} className="size-5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-[15px] font-semibold tracking-tight">{item.name}</p>
              {item.featured ? <FeaturedBadge /> : null}
            </div>
            <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/65">
              {item.category ?? "MCP server"}
            </p>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
          {item.tagline}
        </p>
        {item.tags?.length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.tags.slice(0, 3).map((tag) => (
              <Tag key={tag}>{tag}</Tag>
            ))}
          </div>
        ) : null}
      </button>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
        <AuthBadge auth={item.auth} />
        {installed ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
            <Check aria-hidden="true" className="size-3.5" />
            Installed
          </span>
        ) : (
          <Button onClick={onOpen} size="sm" type="button">
            {item.auth === "token" ? (
              <>
                <KeyRound aria-hidden="true" />
                Set up
              </>
            ) : (
              <>
                <Download aria-hidden="true" />
                Install
              </>
            )}
          </Button>
        )}
      </div>
    </li>
  );
}
