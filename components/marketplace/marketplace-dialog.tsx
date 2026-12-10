"use client";

import {
  ArrowUpRight,
  Check,
  Download,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { AgentAvatarPreview } from "@/components/agent-avatar";
import { BrandIcon, hasBrandIcon } from "@/components/brand-icon";
import { CategoryGlyph } from "@/components/marketplace/catalog-card";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type {
  MarketplaceAgentSummary,
  MarketplaceItemType,
  MarketplaceMcpSummary,
} from "@/lib/marketplace/types";
import { cn } from "@/lib/utils";

function Badge({
  children,
  tone = "muted",
}: {
  children: React.ReactNode;
  tone?: "muted" | "accent" | "success";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-px font-mono text-[9px] uppercase tracking-[0.1em]",
        tone === "accent" &&
          "border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-300",
        tone === "success" &&
          "border-success/25 bg-success/10 text-success",
        tone === "muted" &&
          "border-border/60 bg-muted/35 text-muted-foreground/70",
      )}
    >
      {children}
    </span>
  );
}

export function MarketplaceDialog({
  item,
  type,
  installed,
  onClose,
  onInstall,
  onOpenMcp,
}: {
  item: MarketplaceAgentSummary | MarketplaceMcpSummary | null;
  type: MarketplaceItemType;
  installed: boolean;
  onClose: () => void;
  onInstall: (setup?: Record<string, string>) => Promise<void>;
  onOpenMcp?: (id: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    if (!item || !("fields" in item)) return {};
    return Object.fromEntries(
      (item.fields ?? []).map((field) => [field.key, field.default ?? ""]),
    );
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const agent = type === "agent" ? (item as MarketplaceAgentSummary) : null;
  const mcp = type === "mcp" ? (item as MarketplaceMcpSummary) : null;
  const fields = mcp?.fields ?? [];
  const brand = hasBrandIcon(mcp?.icon);

  async function install() {
    if (!item || busy) return;
    if (type === "mcp") {
      const missing = fields.find(
        (field) => !field.default && !values[field.key]?.trim(),
      );
      if (missing) {
        setError(`Enter ${missing.label.toLowerCase()} to continue.`);
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      await onInstall(values);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The item could not be installed.",
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={Boolean(item)}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <div className="flex items-start gap-3">
            {agent ? (
              <AgentAvatarPreview
                color={agent.color ?? "#8B5CF6"}
                shape={agent.shape ?? "star"}
                size={48}
              />
            ) : mcp ? (
              <span
                className={cn(
                  "grid size-12 shrink-0 place-items-center rounded-xl border",
                  brand
                    ? "border-border/60 bg-muted/40 dark:bg-white/[0.035]"
                    : "border-border/60 bg-accent/40 text-foreground",
                )}
              >
                {brand ? (
                  <BrandIcon className="size-6" slug={mcp.icon} />
                ) : (
                  <CategoryGlyph category={mcp.category} className="size-5" />
                )}
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <DialogTitle className="text-[15px]">
                  {item?.name ?? ""}
                </DialogTitle>
                {item?.featured ? (
                  <Badge tone="accent">
                    <Sparkles aria-hidden="true" className="size-2.5" />
                    Featured
                  </Badge>
                ) : null}
              </div>
              <DialogDescription className="mt-0.5">
                {item?.tagline ?? ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogPanel className="flex max-h-[64dvh] flex-col gap-4 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge>{agent?.role ?? mcp?.category ?? type}</Badge>
            {mcp ? (
              <>
                <Badge>{mcp.transport}</Badge>
                <Badge tone={mcp.auth === "none" ? "success" : "muted"}>
                  {mcp.auth === "oauth" ? (
                    <>
                      <ShieldCheck aria-hidden="true" className="size-2.5" />
                      OAuth
                    </>
                  ) : mcp.auth === "token" ? (
                    <>
                      <KeyRound aria-hidden="true" className="size-2.5" />
                      API key
                    </>
                  ) : (
                    "No setup"
                  )}
                </Badge>
              </>
            ) : null}
            {installed ? (
              <Badge tone="success">
                <Check aria-hidden="true" className="size-2.5" />
                Installed
              </Badge>
            ) : null}
          </div>

          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {item?.description}
          </p>

          {agent?.recommendedMcps?.length ? (
            <div>
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/60">
                Recommended servers
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {agent.recommendedMcps.map((id) => (
                  <button
                    className="rounded-full border border-border/60 bg-muted/25 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                    disabled={!onOpenMcp}
                    key={id}
                    onClick={() => onOpenMcp?.(id)}
                    type="button"
                  >
                    {id.replaceAll("-", " ")}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {mcp?.docsUrl ? (
            <a
              className="inline-flex w-fit items-center gap-1 text-[11.5px] text-muted-foreground underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
              href={mcp.docsUrl}
              rel="noreferrer"
              target="_blank"
            >
              Setup documentation
              <ArrowUpRight aria-hidden="true" className="size-3" />
            </a>
          ) : null}

          {fields.length ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/65">
                Setup fields
              </p>
              {fields.map((field) => (
                <Field className="gap-1.5" key={field.key}>
                  <FieldLabel htmlFor={`marketplace-${field.key}`}>
                    {field.label}
                  </FieldLabel>
                  <Input
                    autoComplete="off"
                    id={`marketplace-${field.key}`}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                    placeholder={field.placeholder}
                    type={field.secret ? "password" : "text"}
                    value={values[field.key] ?? ""}
                  />
                  {field.help ? (
                    <FieldDescription>{field.help}</FieldDescription>
                  ) : null}
                </Field>
              ))}
              <p className="text-[10.5px] leading-relaxed text-muted-foreground/65">
                Values are stored by your local Koda server. They are never
                written to the marketplace repository or shown to the model.
              </p>
            </div>
          ) : null}

          {type === "mcp" ? (
            <p className="text-[10.5px] leading-relaxed text-muted-foreground/60">
              MCP servers run local commands with your permissions. Install
              only servers you trust and give them the narrowest credentials
              that work.
            </p>
          ) : null}

          {error ? (
            <p className="text-[11.5px] text-destructive-foreground">{error}</p>
          ) : null}
        </DialogPanel>

        <DialogFooter>
          <Button
            onClick={onClose}
            size="sm"
            type="button"
            variant="outline"
          >
            Close
          </Button>
          <Button
            disabled={installed}
            loading={busy}
            onClick={() => void install()}
            size="sm"
            type="button"
          >
            {installed ? (
              <>
                <Check aria-hidden="true" />
                Installed
              </>
            ) : (
              <>
                <Download aria-hidden="true" />
                {agent ? `Add ${agent.name}` : "Install server"}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
