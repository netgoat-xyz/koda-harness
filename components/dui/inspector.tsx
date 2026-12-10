"use client";

import { Braces } from "lucide-react";
import { useState } from "react";
import { CodeBlock } from "@/components/ai/code-block";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  DuiComponentDefinition,
  DuiDocument,
} from "@/lib/dui/types";

export function DuiInspector({
  document,
  definitions,
  warnings,
}: {
  document: DuiDocument;
  definitions: DuiComponentDefinition[];
  warnings: string[];
}) {
  const [open, setOpen] = useState(false);
  if (process.env.NODE_ENV === "production") return null;
  const spec = {
    ...document,
    ...(warnings.length ? { __warnings: warnings } : {}),
  };

  return (
    <>
      <Button
        aria-label="Inspect interface"
        className="absolute end-0 top-0 z-1 size-6 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/dui:opacity-100"
        onClick={() => setOpen(true)}
        size="icon-xs"
        title="Inspect interface"
        type="button"
        variant="ghost"
      >
        <Braces aria-hidden="true" className="size-3.5" />
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-[14px]">Interface</DialogTitle>
            <DialogDescription>
              <span className="font-mono">{document.id}</span> ·{" "}
              {document.nodes.length} components · ~
              {Math.ceil(JSON.stringify(spec).length / 4)} tokens
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
            <div className="flex flex-col gap-1">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/60">
                Components
              </p>
              <div className="flex flex-wrap gap-1">
                {document.nodes.map((node) => (
                  <span
                    className="rounded border border-border/60 bg-muted/30 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                    key={node.id}
                  >
                    {node.id}:{node.use ?? node.type}
                  </span>
                ))}
              </div>
            </div>
            {warnings.length ? (
              <div className="flex flex-col gap-1">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-warning-foreground/70">
                  Warnings
                </p>
                <ul className="list-disc ps-4 text-[10.5px] leading-relaxed text-muted-foreground">
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <CodeBlock
              className="my-0"
              code={JSON.stringify(spec, null, 2)}
              compact
              filename="document.json"
              language="json"
            />
            {definitions.length ? (
              <CodeBlock
                className="my-0"
                code={JSON.stringify(definitions, null, 2)}
                compact
                filename="definitions.json"
                language="json"
              />
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button onClick={() => setOpen(false)} size="sm" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
