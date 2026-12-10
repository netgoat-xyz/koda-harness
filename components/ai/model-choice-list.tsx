"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { modelDisplayName } from "@/lib/model-display";
import { cn } from "@/lib/utils";

export type ModelChoice = {
  id: string;
  /** Provider-supplied display name, when available. */
  name: string;
  selected: boolean;
};

export function ModelChoiceList({
  choices,
  names = {},
  onChange,
  onAddManual,
}: {
  choices: ModelChoice[];
  names?: Record<string, string>;
  onChange: (choices: ModelChoice[]) => void;
  onAddManual?: (id: string) => void;
}) {
  const [manual, setManual] = useState("");

  function toggle(id: string, selected: boolean) {
    onChange(
      choices.map((choice) =>
        choice.id === id ? { ...choice, selected } : choice,
      ),
    );
  }

  function addManual() {
    const id = manual.trim();
    if (!id) return;
    onAddManual?.(id);
    setManual("");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!choices.length || choices.every((choice) => choice.selected)}
          onClick={() =>
            onChange(choices.map((choice) => ({ ...choice, selected: true })))
          }
          size="sm"
          type="button"
          variant="outline"
        >
          <Check aria-hidden="true" />
          Select all
        </Button>
        <Button
          disabled={!choices.some((choice) => choice.selected)}
          onClick={() =>
            onChange(choices.map((choice) => ({ ...choice, selected: false })))
          }
          size="sm"
          type="button"
          variant="ghost"
        >
          Clear
        </Button>
        <span className="ms-auto font-mono text-[10px] text-muted-foreground">
          {choices.filter((choice) => choice.selected).length}/{choices.length} selected
        </span>
      </div>

      <div className="max-h-48 overflow-y-auto rounded-xl border bg-background/40 p-1">
        {choices.length ? (
          choices.map((choice) => {
            const label = modelDisplayName(choice.id, {
              ...names,
              ...(choice.name ? { [choice.id]: choice.name } : {}),
            });
            return (
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/50",
                  choice.selected && "bg-accent/35",
                )}
                key={choice.id}
              >
                <Checkbox
                  aria-label={`Select ${label}`}
                  checked={choice.selected}
                  onCheckedChange={(value) => toggle(choice.id, value === true)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">
                    {label}
                  </span>
                  <span className="block truncate font-mono text-[10px] text-muted-foreground">
                    {choice.id}
                  </span>
                </span>
              </label>
            );
          })
        ) : (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            No models discovered yet. Enter the endpoint URL above or add a model id below.
          </p>
        )}
      </div>

      {onAddManual ? (
        <div className="flex items-center gap-2">
          <input
            aria-label="Model id"
            className="h-8 min-w-0 flex-1 rounded-lg border bg-background px-2.5 font-mono text-[12px] outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(event) => setManual(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addManual();
              }
            }}
            placeholder="Add a model id manually"
            value={manual}
          />
          <Button
            disabled={!manual.trim()}
            onClick={addManual}
            size="sm"
            type="button"
            variant="outline"
          >
            <Plus aria-hidden="true" />
            Add
          </Button>
        </div>
      ) : null}
    </div>
  );
}
