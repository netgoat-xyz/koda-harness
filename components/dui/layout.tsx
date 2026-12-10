"use client";

import type { ReactNode } from "react";
import {
  Accordion as AccordionPrimitive,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Markdown } from "@/components/ai/markdown";
import {
  Tabs as TabsRoot,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@/components/ui/tabs";
import type { DuiComponentProps } from "@/components/dui/runtime";
import {
  asArray,
  asBool,
  asNumber,
  asRecord,
  asText,
  clampNumber,
  gapClass,
  itemKey,
  rowAlign,
  rowJustify,
  stackAlign,
  surfaceWidth,
} from "@/components/dui/helpers";
import { cn } from "@/lib/utils";

export function Stack({ props, children }: DuiComponentProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        gapClass(props.gap),
        stackAlign(props.align),
        asBool(props.padding) && "p-1",
        asBool(props.divided) && "divide-y divide-border/50",
      )}
    >
      {children}
    </div>
  );
}

export function Row({ props, children }: DuiComponentProps) {
  return (
    <div
      className={cn(
        "flex min-w-0",
        asBool(props.wrap) ? "flex-wrap" : "flex-nowrap",
        gapClass(props.gap),
        rowAlign(props.align),
        rowJustify(props.justify),
        asBool(props.dividers) &&
          !asBool(props.wrap) &&
          "divide-x divide-border/50 [&>*]:px-3 [&>*:first-child]:ps-0 [&>*:last-child]:pe-0",
      )}
    >
      {children}
    </div>
  );
}

const GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-6",
};

export function Grid({ props, children }: DuiComponentProps) {
  const cols = Math.round(clampNumber(props.cols, 1, 6, 2));
  return (
    <div
      className={cn(
        "grid min-w-0",
        GRID_COLS[cols] ?? GRID_COLS[2],
        gapClass(props.gap),
        props.align === "center" && "items-center",
        props.align === "end" && "items-end",
        props.align === "stretch" && "items-stretch",
      )}
    >
      {children}
    </div>
  );
}

export function Container({ props, children }: DuiComponentProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full min-w-0",
        surfaceWidth(props.width),
        asBool(props.padding) && "px-1",
      )}
    >
      {children}
    </div>
  );
}

export function SplitPane({ props, children }: DuiComponentProps) {
  const ratio = clampNumber(props.ratio, 0.2, 0.8, 0.5);
  const vertical = props.direction === "vertical";
  return (
    <div
      className={cn(
        "flex min-w-0",
        vertical ? "flex-col" : "flex-col gap-3 sm:flex-row",
        gapClass(props.gap),
      )}
    >
      <div
        className={cn("min-w-0", !vertical && "sm:shrink-0")}
        style={vertical ? undefined : { flexBasis: `${Math.round(ratio * 100)}%` }}
      >
        {children[0] ?? null}
      </div>
      <div className="min-w-0 flex-1">{children[1] ?? null}</div>
      {children.slice(2)}
    </div>
  );
}

function panelLabel(value: unknown, index: number) {
  if (typeof value === "string" && value.trim()) return value.trim();
  const record = asRecord(value);
  return (
    asText(record.label ?? record.title ?? record.name, "") ||
    `Section ${index + 1}`
  );
}

export function Tabs({ props, children, childNodes }: DuiComponentProps) {
  const labels = asArray(props.labels);
  if (!labels.length || !children.length) {
    return (
      <div className={cn("flex min-w-0 flex-col", gapClass(props.gap))}>
        {children}
      </div>
    );
  }
  const requested = asText(props.value, "");
  const initial = Math.max(
    0,
    labels.findIndex((label, index) => panelLabel(label, index) === requested),
  );
  return (
    <TabsRoot defaultValue={initial} className="min-w-0">
      <TabsList
        className="w-full justify-start overflow-x-auto"
        variant={props.variant === "underline" ? "underline" : "default"}
      >
        {labels.map((label, index) => (
          <TabsTab
            className="shrink-0 px-2.5 text-[12px]"
            key={`${panelLabel(label, index)}-${index}`}
            value={index}
          >
            {panelLabel(label, index)}
          </TabsTab>
        ))}
      </TabsList>
      {children.map((child, index) => (
        <TabsPanel className="pt-2.5" key={childNodes[index]?.id ?? index} value={index}>
          {child}
        </TabsPanel>
      ))}
    </TabsRoot>
  );
}

export function Accordion({ props, children, childNodes }: DuiComponentProps) {
  const items = asArray(props.items);
  const labels = asArray(props.labels);
  const multiple = asBool(props.multiple);
  const panels: Array<{ key: string; label: string; content: ReactNode }> = [];

  if (items.length) {
    items.forEach((item, index) => {
      const record = asRecord(item);
      const title = asText(record.title ?? record.label, `Section ${index + 1}`);
      const body = asText(record.text ?? record.content ?? record.description, "");
      panels.push({
        key: itemKey(item, index),
        label: title,
        content: body ? <Markdown compact content={body} /> : null,
      });
    });
  } else {
    children.forEach((child, index) => {
      panels.push({
        key: childNodes[index]?.id ?? `panel-${index}`,
        label: panelLabel(labels[index], index),
        content: child,
      });
    });
  }

  if (!panels.length) return null;
  return (
    <div className="min-w-0 border-t border-border/50">
      <AccordionPrimitive multiple={multiple}>
        {panels.map((panel, index) => (
          <AccordionItem key={panel.key} value={index}>
            <AccordionTrigger className="py-2.5 text-[12.5px]">
              {panel.label}
            </AccordionTrigger>
            <AccordionPanel className="pb-3">{panel.content}</AccordionPanel>
          </AccordionItem>
        ))}
      </AccordionPrimitive>
    </div>
  );
}

export function Separator({ props }: DuiComponentProps) {
  const vertical = props.orientation === "vertical";
  if (!asText(props.label, "")) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "bg-border/70",
          vertical ? "mx-auto h-full w-px" : "my-1 h-px w-full",
        )}
      />
    );
  }
  return (
    <div className="flex items-center gap-3">
      <span className="h-px flex-1 bg-border/70" />
      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/60">
        {asText(props.label)}
      </span>
      <span className="h-px flex-1 bg-border/70" />
    </div>
  );
}

export function ScrollArea({ props, children }: DuiComponentProps) {
  const height = asNumber(props.height, 0);
  const maxHeight = asNumber(props.maxHeight, height || 320);
  return (
    <div
      className="min-w-0 overflow-y-auto overscroll-contain pe-1 [scrollbar-width:thin]"
      style={{
        ...(height ? { height } : {}),
        maxHeight,
      }}
    >
      {children}
    </div>
  );
}
