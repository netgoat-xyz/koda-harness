"use client";

import {
  Check,
  CircleCheck,
  CircleX,
  ExternalLink,
  FileText,
  Info,
  Inbox,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Markdown } from "@/components/ai/markdown";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DuiComponentProps } from "@/components/dui/runtime";
import {
  asArray,
  asBool,
  asNumber,
  asRecord,
  asText,
  asTone,
  alertVariant,
  badgeVariant,
  displayValue,
  itemKey,
  subtleCard,
  textSizeClass,
  textWeightClass,
  toneDotClass,
  toneTextClass,
} from "@/components/dui/helpers";
import { safeHref, safeSrc } from "@/lib/dui/schema";
import { cn } from "@/lib/utils";

const TONE_ICON: Record<string, LucideIcon> = {
  neutral: Info,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  muted: Info,
};

export function MarkdownView({ props }: DuiComponentProps) {
  return (
    <div className="min-w-0">
      <Markdown compact={asBool(props.compact)} content={asText(props.text, "")} />
    </div>
  );
}

export function TextView({ props }: DuiComponentProps) {
  const tone = asTone(props.tone);
  return (
    <p
      className={cn(
        "min-w-0 whitespace-pre-wrap leading-relaxed",
        textSizeClass(props.size),
        textWeightClass(props.weight),
        toneTextClass(tone),
        asBool(props.mono) && "font-mono text-[12px]",
      )}
    >
      {asText(props.value, "")}
    </p>
  );
}

function actionLabel(runtime: DuiComponentProps["runtime"], id: unknown, fallback: string) {
  const key = asText(id, "");
  return runtime.actions[key]?.label ?? fallback;
}

export function Callout({ props }: DuiComponentProps) {
  const tone = asTone(props.tone ?? "info");
  const Icon = TONE_ICON[tone] ?? Info;
  return (
    <Alert className="rounded-lg" variant={alertVariant(tone)}>
      <Icon aria-hidden="true" />
      <div className="col-start-2 flex min-w-0 flex-col gap-0.5">
        {asText(props.title, "") ? <AlertTitle>{asText(props.title)}</AlertTitle> : null}
        <AlertDescription className="whitespace-pre-wrap text-[12px] leading-relaxed">
          {asText(props.text, "")}
        </AlertDescription>
      </div>
    </Alert>
  );
}

export function AlertView({ props, node, runtime }: DuiComponentProps) {
  const tone = asTone(props.tone ?? "warning");
  const Icon = TONE_ICON[tone] ?? Info;
  const actionId = asText(props.action, "");
  return (
    <Alert className="rounded-lg" variant={alertVariant(tone)}>
      <Icon aria-hidden="true" />
      <div className="col-start-2 flex min-w-0 flex-col gap-0.5">
        {asText(props.title, "") ? <AlertTitle>{asText(props.title)}</AlertTitle> : null}
        <AlertDescription className="whitespace-pre-wrap text-[12px] leading-relaxed">
          {asText(props.text, "")}
        </AlertDescription>
      </div>
      {actionId ? (
        <AlertAction>
          <Button
            disabled={runtime.disabled}
            onClick={() => runtime.dispatch(actionId, undefined, undefined, node.id)}
            size="sm"
            type="button"
            variant="outline"
          >
            {actionLabel(runtime, actionId, asText(props.actionLabel, "Continue"))}
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function statusTone(status: unknown) {
  return status === "online"
    ? "success"
    : status === "away"
      ? "warning"
      : status === "busy"
        ? "danger"
        : "muted";
}

export function AvatarView({ props }: DuiComponentProps) {
  const name = asText(props.name, "Agent");
  const size = Math.round(asNumber(props.size, 28));
  const src = safeSrc(props.src);
  const status = asText(props.status, "");
  const color = asText(props.color, "");
  const safeColor = /^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined;
  return (
    <span className="relative inline-flex shrink-0">
      <AvatarRoot
        aria-label={name}
        role="img"
        style={{ "--avatar-size": `${size}px` } as React.CSSProperties}
      >
        {src ? <AvatarImage alt={name} src={src} /> : null}
        <AvatarFallback
          className="text-foreground"
          style={safeColor ? { backgroundColor: safeColor } : undefined}
        >
          {initials(name)}
        </AvatarFallback>
      </AvatarRoot>
      {status ? (
        <span
          aria-label={status}
          className={cn(
            "absolute -end-0.5 -bottom-0.5 size-2 rounded-full border-2 border-background",
            toneDotClass(statusTone(status)),
          )}
        />
      ) : null}
    </span>
  );
}

export function ImageView({ props }: DuiComponentProps) {
  const src = safeSrc(props.src);
  if (!src) {
    return (
      <div className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-dashed border-border/60 px-4 py-5 text-center">
        <Inbox aria-hidden="true" className="size-5 text-muted-foreground/60" />
        <p className="text-[12px] font-medium text-foreground">Image unavailable</p>
        <p className="text-[10.5px] text-muted-foreground">
          The image URL was missing or unsafe.
        </p>
      </div>
    );
  }
  const height = Math.round(asNumber(props.height, 0));
  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/25">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt={asText(props.alt, "")}
        className={cn("w-full", props.fit === "cover" ? "object-cover" : "object-contain")}
        loading="lazy"
        src={src}
        style={height ? { height } : { maxHeight: 420 }}
      />
      {asText(props.caption, "") ? (
        <figcaption className="border-t border-border/50 px-3 py-1.5 text-[10.5px] text-muted-foreground">
          {asText(props.caption)}
        </figcaption>
      ) : null}
    </figure>
  );
}

export function FilePreview({ props }: DuiComponentProps) {
  const name = asText(props.name, "File");
  const preview = asText(props.preview, "");
  const href = safeHref(props.url);
  return (
    <div className={cn(subtleCard(), "min-w-0 px-3 py-2.5")}>
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground">
          <FileText aria-hidden="true" className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-foreground">{name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[9px] text-muted-foreground/70">
            {asText(props.path, "") ? <span className="truncate">{asText(props.path)}</span> : null}
            {asText(props.kind, "") ? <span>{asText(props.kind)}</span> : null}
            {asText(props.size, "") ? <span>{asText(props.size)}</span> : null}
          </div>
        </div>
        {href ? (
          <Button
            aria-label={`Open ${name}`}
            className="size-7 shrink-0 text-muted-foreground"
            render={<a href={href} rel="noreferrer noopener" target="_blank" />}
            size="icon-xs"
            variant="ghost"
          >
            <ExternalLink aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {preview ? (
        <details className="group mt-2">
          <summary className="w-fit cursor-pointer list-none text-[10.5px] text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
            Preview
          </summary>
          <pre className="mt-1.5 max-h-56 overflow-auto rounded-md border border-border/50 bg-code px-2.5 py-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap text-code-foreground">
            {preview.slice(0, 12_000)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

const CARD_TONE: Record<string, string> = {
  info: "border-info/20",
  success: "border-success/20",
  warning: "border-warning/20",
  danger: "border-destructive/20",
  muted: "border-border/50",
  neutral: "border-border/60",
};

export function Card({ props, children, node, runtime }: DuiComponentProps) {
  const tone = asTone(props.tone);
  const actionId = asText(props.action, "");
  return (
    <div
      className={cn(
        subtleCard(),
        "min-w-0 px-3.5 py-3",
        CARD_TONE[tone] ?? CARD_TONE.neutral,
        asBool(props.interactive) && actionId && "transition-colors hover:bg-card/55",
      )}
    >
      {asText(props.title, "") || asText(props.description, "") ? (
        <div className="mb-2 flex min-w-0 flex-col gap-0.5">
          {asText(props.title, "") ? (
            <p className="text-[12.5px] font-semibold text-foreground">
              {asText(props.title)}
            </p>
          ) : null}
          {asText(props.description, "") ? (
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {asText(props.description)}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
      {asText(props.footer, "") || actionId ? (
        <div className="mt-2.5 flex items-center gap-2 border-t border-border/40 pt-2">
          <p className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground/70">
            {asText(props.footer, "")}
          </p>
          {actionId ? (
            <Button
              disabled={runtime.disabled}
              onClick={() => runtime.dispatch(actionId, undefined, undefined, node.id)}
              size="xs"
              type="button"
              variant="ghost"
            >
              {actionLabel(runtime, actionId, "Continue")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function listItem(raw: unknown) {
  if (typeof raw === "string") {
    return { title: raw, description: "", tone: "neutral" as const, action: "" };
  }
  const record = asRecord(raw);
  return {
    title: asText(record.title ?? record.label ?? record.text ?? record.name, "") ||
      displayValue(raw),
    description: asText(record.description ?? record.detail ?? record.hint, ""),
    tone: asTone(record.tone),
    action: asText(record.action, ""),
  };
}

export function List({ props, node, runtime }: DuiComponentProps) {
  const items = asArray(props.items);
  if (!items.length) return null;
  const style = asText(props.style, "bullet");
  const compact = asBool(props.compact);
  return (
    <div className="min-w-0">
      {asText(props.title, "") ? (
        <p className="mb-1.5 text-[12px] font-medium text-foreground">
          {asText(props.title)}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {items.slice(0, 30).map((raw, index) => {
          const item = listItem(raw);
          const content = (
            <>
              {style === "check" ? (
                <Check
                  aria-hidden="true"
                  className={cn("mt-0.5 size-3.5 shrink-0", toneTextClass(item.tone === "neutral" ? "success" : item.tone))}
                />
              ) : style === "number" ? (
                <span className="mt-px w-4 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground/70">
                  {index + 1}.
                </span>
              ) : style === "plain" ? null : (
                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground/50" />
              )}
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[12.5px] leading-relaxed", toneTextClass(item.tone))}>
                  {item.title}
                </span>
                {item.description ? (
                  <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted-foreground">
                    {item.description}
                  </span>
                ) : null}
              </span>
            </>
          );
          return (
            <li
              className={cn("flex gap-2", compact ? "py-0.5" : "py-1")}
              key={itemKey(raw, index)}
            >
              {item.action ? (
                <button
                  className="flex w-full min-w-0 gap-2 rounded-md text-left transition-colors hover:bg-accent/30"
                  disabled={runtime.disabled}
                  onClick={() =>
                    runtime.dispatch(item.action, undefined, undefined, node.id)
                  }
                  type="button"
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EmptyStateView({ props, node, runtime }: DuiComponentProps) {
  const iconName = asText(props.icon, "");
  const actionId = asText(props.action, "");
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl border border-dashed border-border/60 px-4 py-6 text-center">
      {iconName === "search" ? (
        <Sparkles aria-hidden="true" className="mb-1 size-5 text-muted-foreground/60" />
      ) : iconName === "file" ? (
        <FileText aria-hidden="true" className="mb-1 size-5 text-muted-foreground/60" />
      ) : (
        <Inbox aria-hidden="true" className="mb-1 size-5 text-muted-foreground/60" />
      )}
      <p className="text-[12.5px] font-medium text-foreground">
        {asText(props.title, "Nothing here")}
      </p>
      {asText(props.description, "") ? (
        <p className="max-w-sm text-[11px] leading-relaxed text-muted-foreground">
          {asText(props.description)}
        </p>
      ) : null}
      {actionId ? (
        <Button
          className="mt-1.5"
          disabled={runtime.disabled}
          onClick={() => runtime.dispatch(actionId, undefined, undefined, node.id)}
          size="sm"
          type="button"
          variant="outline"
        >
          {actionLabel(runtime, actionId, asText(props.actionLabel, "Continue"))}
        </Button>
      ) : null}
    </div>
  );
}

export function BadgeChip({ props }: DuiComponentProps) {
  const tone = asTone(props.tone);
  return (
    <Badge size="sm" variant={badgeVariant(tone)}>
      {asText(props.label, "")}
    </Badge>
  );
}
