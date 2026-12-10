"use client";

import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Cpu,
  RefreshCw,
  Search,
  Settings2,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { ReasoningEffort } from "@/components/aicss/ReasoningEffort";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { discoverProviderModels } from "@/lib/ai-client";
import {
  clampEffort,
  EFFORT_LABEL,
  modelBlurb,
  reasoningProfile,
} from "@/lib/ai/reasoning";
import type { ProviderView, ReasoningEffort as Effort } from "@/lib/ai/types";
import { modelDisplayName, modelMatches } from "@/lib/model-display";
import { cn } from "@/lib/utils";

function ToolsSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      aria-checked={checked}
      aria-label="Enable tools"
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-popover",
        checked ? "bg-primary" : "bg-input",
      )}
      onClick={() => onChange(!checked)}
      role="switch"
      type="button"
    >
      <span
        className={cn(
          "absolute left-0.5 top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-background shadow-xs transition-transform",
          checked && "translate-x-4.5",
        )}
      />
    </button>
  );
}

export function ModelPicker({
  providers,
  providerId,
  model,
  effort,
  onProviderChange,
  onModelChange,
  onEffortChange,
  onProvidersChanged,
  toolsEnabled = true,
  onToolsChange,
  modelNames = {},
  disabled = false,
  className,
}: {
  providers: ProviderView[];
  providerId?: string;
  model?: string;
  effort: Effort;
  modelNames?: Record<string, string>;
  onProviderChange: (id: string) => void;
  onModelChange: (model: string) => void;
  onEffortChange: (effort: Effort) => void;
  onProvidersChanged?: (providers: ProviderView[]) => void;
  toolsEnabled?: boolean;
  onToolsChange?: (enabled: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [effortOpen, setEffortOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const configured = providers.filter(
    (provider) => provider.enabled && (provider.configured || provider.available),
  );
  const active =
    configured.find((provider) => provider.id === providerId) ?? configured[0];
  const activeModels = active?.models ?? [];
  const selectedModel =
    model && activeModels.includes(model)
      ? model
      : active?.defaultModel || activeModels[0] || model || "";

  const normalizedQuery = query.trim().toLowerCase();
  const modelOptions =
    selectedModel && !activeModels.includes(selectedModel)
      ? [selectedModel, ...activeModels]
      : activeModels;
  const filteredModels = normalizedQuery
    ? modelOptions.filter((item) => modelMatches(item, normalizedQuery, modelNames))
    : modelOptions;

  const profile = reasoningProfile(active?.kind, selectedModel, active?.local);
  const effectiveEffort = clampEffort(profile, effort);
  // Switching models can invalidate the stored level; snap to a supported one.
  useEffect(() => {
    if (effectiveEffort !== effort) onEffortChange(effectiveEffort);
  }, [effectiveEffort, effort, onEffortChange]);
  const effortLabel = EFFORT_LABEL[effectiveEffort];
  const effortStops = profile.levels.map((level) => EFFORT_LABEL[level]);
  const effortValue = Math.max(0, profile.levels.indexOf(effectiveEffort));
  const focusIndex = Math.max(filteredModels.indexOf(selectedModel), 0);

  // Arrow keys roam the model list; Enter/Space selects via the native button.
  function handleListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const options = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [],
    );
    if (options.length === 0) return;
    event.preventDefault();
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? options.length - 1
          : event.key === "ArrowDown"
            ? Math.min(current + 1, options.length - 1)
            : Math.max(current - 1, 0);
    const target = options[next];
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }

  async function refreshModels() {
    if (!active) return;
    setRefreshing(true);
    setRefreshError("");
    try {
      const data = await discoverProviderModels(active.id, { persist: true });
      const preferred = data.provider?.defaultModel ?? data.models[0];
      const next = providers.map((provider) =>
        provider.id === active.id
          ? {
              ...provider,
              ...(data.provider ?? {}),
              models: data.models,
              defaultModel: preferred ?? provider.defaultModel,
              available: true,
              configured: true,
              settings: {
                ...provider.settings,
                models: data.models,
                defaultModel: preferred ?? provider.defaultModel,
              },
            }
          : provider,
      );
      onProvidersChanged?.(next);
      if (!data.models.includes(selectedModel)) {
        onModelChange(preferred ?? selectedModel);
      }
    } catch (cause) {
      setRefreshError(
        cause instanceof Error ? cause.message : "Could not refresh models.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  function selectProvider(id: string) {
    const next = providers.find((provider) => provider.id === id);
    onProviderChange(id);
    if (next?.defaultModel) onModelChange(next.defaultModel);
    setQuery("");
  }

  function selectModel(id: string) {
    onModelChange(id);
    setOpen(false);
  }

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <button
            aria-label="Choose model"
            className={cn(
              "flex h-8 min-w-0 items-center gap-1.5 rounded-full px-2.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-64",
              open && "bg-accent",
              className,
            )}
            disabled={disabled}
            type="button"
          />
        }
      >
        {active?.local ? (
          <Cpu aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              active?.available
                ? "bg-success"
                : active?.configured
                  ? "bg-success/60"
                  : "bg-muted-foreground/40",
            )}
          />
        )}
        <span className="max-w-28 truncate text-[12.5px] font-medium text-foreground sm:max-w-40">
          {selectedModel ? modelDisplayName(selectedModel, modelNames) : "Choose a model"}
        </span>
        {profile.mode !== "none" ? (
          <span className="shrink-0 text-[12px] text-muted-foreground">
            {effortLabel}
          </span>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </PopoverTrigger>

      <PopoverPopup
        align="end"
        className="w-92 max-w-[calc(100vw-1.5rem)] overflow-hidden p-0"
        sideOffset={6}
      >
        {configured.length === 0 ? (
          <div className="flex flex-col items-start gap-2.5 p-4">
            <span className="grid size-9 place-items-center rounded-full bg-muted">
              <Cpu aria-hidden="true" className="size-4 text-muted-foreground" />
            </span>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              No provider is connected yet. Add an API key, or start Ollama or
              llama.cpp locally.
            </p>
            <Button render={<Link href="/app/settings" />} size="sm">
              <Settings2 aria-hidden="true" />
              Connect a provider
            </Button>
          </div>
        ) : (
          <>
            {configured.length > 1 ? (
              <div
                aria-label="Providers"
                className="flex gap-1 overflow-x-auto border-b border-border p-1.5 scrollbar-none"
              >
                {configured.map((provider) => (
                  <button
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                      active?.id === provider.id
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                    key={provider.id}
                    onClick={() => selectProvider(provider.id)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        provider.available
                          ? "bg-success"
                          : provider.configured
                            ? "bg-success/60"
                            : "bg-muted-foreground/40",
                      )}
                    />
                    {provider.name}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Only show models exposed by the active provider. */}
            <div className="p-1.5">
              <InputGroup className="mb-1.5 h-8">
                <InputGroupAddon>
                  <Search aria-hidden="true" className="size-3.5" />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label="Search models"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search models"
                  type="search"
                  value={query}
                />
              </InputGroup>
              <div
                aria-label="Models"
                className="max-h-56 overflow-y-auto"
                onKeyDown={handleListKeyDown}
                ref={listRef}
                role="radiogroup"
              >
                {filteredModels.length ? (
                  filteredModels.map((id, index) => {
                    const selected = id === selectedModel;
                    return (
                      <button
                        aria-checked={selected}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                          selected && "bg-accent/40",
                        )}
                        key={id}
                        onClick={() => selectModel(id)}
                        role="radio"
                        tabIndex={index === focusIndex ? 0 : -1}
                        type="button"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[12px] font-medium text-foreground">
                              {modelDisplayName(id, modelNames)}
                            </span>
                            {id === active?.defaultModel ? (
                              <span className="shrink-0 rounded-sm bg-muted px-1 py-px text-[9px] font-medium text-muted-foreground">
                                Default
                              </span>
                            ) : null}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {modelBlurb(id)}
                          </span>
                        </span>
                        {selected ? (
                          <Check aria-hidden="true" className="size-3.5 shrink-0 text-info-foreground" />
                        ) : null}
                      </button>
                    );
                  })
                ) : (
                  <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">
                    No models match “{query}”.
                  </p>
                )}
              </div>
            </div>

            {/* Effort */}
            <div className="border-t border-border">
              <button
                aria-expanded={effortOpen}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => setEffortOpen((value) => !value)}
                type="button"
              >
                <span className="flex-1 font-heading text-[12.5px] font-medium text-foreground">
                  Effort
                </span>
                <span className="text-[12px] text-muted-foreground">
                  {profile.mode === "none" ? "Not supported" : effortLabel}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 shrink-0 text-muted-foreground transition-transform",
                    effortOpen && "rotate-90",
                  )}
                />
              </button>
              {effortOpen ? (
                <div className="px-3 pb-3">
                  {profile.mode === "none" ? (
                    <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
                      {modelDisplayName(selectedModel, modelNames)} does not
                      expose thinking levels. Answers run at the model&apos;s
                      default depth.
                    </p>
                  ) : (
                    <>
                      <ReasoningEffort
                        className="-mt-1"
                        model={modelDisplayName(selectedModel, modelNames)}
                        onValueChange={(index) =>
                          onEffortChange(
                            profile.levels[index] ?? profile.default,
                          )
                        }
                        stops={effortStops}
                        value={effortValue}
                      />
                      <div
                        aria-hidden="true"
                        className="mt-0.5 flex items-center justify-between px-1 text-[9px] text-muted-foreground/60"
                      >
                        {effortStops.map((label, index) => (
                          <span
                            className={cn(
                              index === effortValue &&
                                "font-medium text-foreground",
                            )}
                            key={label}
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {/* Tools */}
            {onToolsChange ? (
              <div className="flex items-center gap-2 border-t border-border px-3 py-2.5">
                <Wrench aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="flex-1 font-heading text-[12.5px] font-medium text-foreground">
                  Tools
                </span>
                <span className="text-[12px] text-muted-foreground">
                  {toolsEnabled ? "On" : "Off"}
                </span>
                <ToolsSwitch checked={toolsEnabled} onChange={onToolsChange} />
              </div>
            ) : null}

            {/* Footer */}
            <div className="border-t border-border">
              {refreshError ? (
                <p className="flex items-start gap-1.5 px-3 pt-2 text-[10.5px] leading-relaxed text-destructive-foreground">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                  {refreshError}
                </p>
              ) : null}
              <div className="flex items-center gap-2 px-3 py-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    active?.available ? "bg-success" : "bg-muted-foreground/40",
                  )}
                />
                <p className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                  {active?.name} · {activeModels.length} models
                </p>
                <Button
                  aria-label="Refresh models"
                  className="size-7 text-muted-foreground"
                  disabled={!active || refreshing}
                  onClick={() => void refreshModels()}
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  {refreshing ? (
                    <Spinner className="size-3.5" />
                  ) : (
                    <RefreshCw aria-hidden="true" />
                  )}
                </Button>
                <Button
                  aria-label="Provider settings"
                  className="size-7 text-muted-foreground"
                  render={<Link href="/app/settings" />}
                  size="icon-xs"
                  variant="ghost"
                >
                  <Settings2 aria-hidden="true" />
                </Button>
              </div>
              <p className="bg-muted/40 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
                Models are discovered from your connected providers and cached
                locally.{" "}
                <Link
                  className="font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground"
                  href="/app/settings"
                >
                  Learn more
                </Link>
              </p>
            </div>
          </>
        )}
      </PopoverPopup>
    </Popover>
  );
}