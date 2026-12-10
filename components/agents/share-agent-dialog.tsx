"use client";

import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AgentAvatarPreview } from "@/components/agent-avatar";
import { AgentStylePicker } from "@/components/agents/agent-style-picker";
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
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import { apiRequest } from "@/lib/api";
import {
  buildAgentManifest,
  defaultShareDraft,
  githubNewAgentUrl,
  marketplaceIndexEntry,
  type AgentListingDraft,
} from "@/lib/marketplace/agent-export";
import type { Agent, McpServer } from "@/lib/types";
import { cn } from "@/lib/utils";

const EFFORT_OPTIONS: Array<{
  label: string;
  value: AgentListingDraft["effort"];
}> = [
  { label: "Off", value: "off" },
  { label: "Low", value: "low" },
  { label: "Medium", value: "medium" },
  { label: "High", value: "high" },
  { label: "Max", value: "max" },
];

const MARKETPLACE_ID_BY_ICON: Record<string, string> = {
  brave: "brave-search",
  google: "google-workspace",
  googlemaps: "google-maps",
  huggingface: "hugging-face",
  postgresql: "postgres",
};

function marketplaceIdFor(server: McpServer) {
  if (server.icon) {
    return MARKETPLACE_ID_BY_ICON[server.icon] ?? server.icon;
  }
  return server.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function ShareAgentDialog({
  agent,
  onClose,
}: {
  agent: Agent;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<AgentListingDraft>(() =>
    defaultShareDraft(agent),
  );
  const [mcps, setMcps] = useState<McpServer[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    apiRequest<{ servers: McpServer[] }>("/api/mcp")
      .then((data) => {
        if (alive) setMcps(data.servers);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const manifest = useMemo(() => buildAgentManifest(draft), [draft]);
  const indexEntry = useMemo(
    () => marketplaceIndexEntry(manifest),
    [manifest],
  );
  const manifestJson = useMemo(
    () => JSON.stringify(manifest, null, 2),
    [manifest],
  );
  const indexJson = useMemo(
    () => JSON.stringify(indexEntry, null, 2),
    [indexEntry],
  );

  function patch(patch: Partial<AgentListingDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function toggleMcp(id: string) {
    patch({
      recommendedMcps: draft.recommendedMcps.includes(id)
        ? draft.recommendedMcps.filter((item) => item !== id)
        : [...draft.recommendedMcps, id],
    });
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toastManager.add({
        title: `${label} copied`,
        description: "Paste it into the marketplace repository when you are ready.",
        type: "success",
      });
    } catch {
      setError("The clipboard is not available in this browser.");
    }
  }

  function download() {
    try {
      const blob = new Blob([manifestJson], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${manifest.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toastManager.add({
        title: "Manifest downloaded",
        description: "Commit it to agents/ and add the index entry.",
        type: "success",
      });
    } catch {
      setError("The manifest could not be downloaded.");
    }
  }

  const githubUrl = githubNewAgentUrl(manifest);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 aria-hidden="true" className="size-4 text-muted-foreground" />
            Share {agent.name} to the marketplace
          </DialogTitle>
          <DialogDescription>
            Customize the public listing and the prompt that ships with it.
            Download the manifest, or open a prefilled GitHub file and commit it
            to the community repository.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel className="flex max-h-[66dvh] flex-col gap-4 overflow-y-auto">
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
            <AgentAvatarPreview
              color={draft.color}
              shape={draft.shape}
              size={44}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {draft.name.trim() || "New agent"}
              </p>
              <p className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
                {draft.role.trim() || "Role"}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="share-name">Name</FieldLabel>
              <Input
                id="share-name"
                onChange={(event) => patch({ name: event.target.value })}
                value={draft.name}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="share-role">Role</FieldLabel>
              <Input
                id="share-role"
                onChange={(event) => patch({ role: event.target.value })}
                value={draft.role}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="share-category">Category</FieldLabel>
              <Input
                id="share-category"
                onChange={(event) => patch({ category: event.target.value })}
                placeholder="Engineering"
                value={draft.category}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="share-tags">Tags</FieldLabel>
              <Input
                id="share-tags"
                onChange={(event) => patch({ tags: event.target.value })}
                placeholder="research, sources, brief"
                value={draft.tags}
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="share-tagline">Tagline</FieldLabel>
            <Input
              id="share-tagline"
              onChange={(event) => patch({ tagline: event.target.value })}
              placeholder="Turns open questions into sourced briefs."
              value={draft.tagline}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="share-description">Description</FieldLabel>
            <Textarea
              id="share-description"
              onChange={(event) => patch({ description: event.target.value })}
              rows={3}
              value={draft.description}
            />
          </Field>

          <AgentStylePicker
            color={draft.color}
            onColorChange={(color) => patch({ color })}
            onShapeChange={(shape) => patch({ shape })}
            shape={draft.shape}
          />

          <Field>
            <FieldLabel htmlFor="share-prompt">System prompt</FieldLabel>
            <Textarea
              className="font-mono text-[11.5px]"
              id="share-prompt"
              onChange={(event) => patch({ systemPrompt: event.target.value })}
              placeholder="You are…"
              rows={7}
              value={draft.systemPrompt}
            />
            <FieldDescription>
              This is the part that makes the agent useful. Edit it before
              sharing; do not include secrets or private workspace data.
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="share-greeting">Greeting</FieldLabel>
            <Textarea
              id="share-greeting"
              onChange={(event) => patch({ greeting: event.target.value })}
              rows={2}
              value={draft.greeting}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="share-temperature">Temperature</FieldLabel>
              <Input
                id="share-temperature"
                max={2}
                min={0}
                onChange={(event) =>
                  patch({ temperature: event.target.value })
                }
                step={0.1}
                type="number"
                value={draft.temperature}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="share-effort">Reasoning effort</FieldLabel>
              <Select
                items={EFFORT_OPTIONS.map((option) => ({ ...option }))}
                onValueChange={(next) => {
                  const value = (
                    next as { value?: AgentListingDraft["effort"] } | null
                  )?.value;
                  if (value) patch({ effort: value });
                }}
                value={
                  EFFORT_OPTIONS.map((option) => ({ ...option })).find(
                    (option) => option.value === draft.effort,
                  ) ?? null
                }
              >
                <SelectTrigger id="share-effort">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {EFFORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={{ ...option }}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
            <div>
              <p className="text-xs font-medium">Tools enabled</p>
              <p className="text-[10.5px] text-muted-foreground">
                Include the agent&apos;s tool access in the published copy.
              </p>
            </div>
            <Switch
              aria-label="Enable tools for the published agent"
              checked={draft.toolsEnabled}
              onCheckedChange={(checked) => patch({ toolsEnabled: checked })}
            />
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/65">
              Recommended MCP servers
            </p>
            {mcps.length ? (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {mcps.map((server) => {
                  const id = marketplaceIdFor(server);
                  const checked = draft.recommendedMcps.includes(id);
                  return (
                    <button
                      className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-2 text-left transition-colors hover:bg-accent/50 disabled:pointer-events-none disabled:opacity-50"
                      key={server.id}
                      onClick={() => toggleMcp(id)}
                      type="button"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded border",
                          checked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background",
                        )}
                      >
                        {checked ? (
                          <Check aria-hidden="true" className="size-3" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium">
                          {server.name}
                        </span>
                        <span className="block truncate font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/60">
                          {server.category ?? server.transport}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                No MCP servers installed yet. Add them in Plugins → MCP servers
                and they will be available here.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Deploying is a two-file change: commit{" "}
              <span className="font-mono text-foreground">{manifest.path}</span>{" "}
              and add this summary to{" "}
              <span className="font-mono text-foreground">marketplace.json</span>.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                onClick={() => void copy(manifestJson, "Manifest")}
                size="xs"
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" />
                Copy manifest
              </Button>
              <Button
                onClick={() => void copy(indexJson, "Index entry")}
                size="xs"
                type="button"
                variant="outline"
              >
                <Copy aria-hidden="true" />
                Copy index entry
              </Button>
            </div>
          </div>

          {error ? (
            <p className="text-[11.5px] text-destructive-foreground">{error}</p>
          ) : null}
        </DialogPanel>

        <DialogFooter>
          <Button onClick={onClose} size="sm" type="button" variant="ghost">
            Cancel
          </Button>
          <Button onClick={download} size="sm" type="button" variant="outline">
            <Download aria-hidden="true" />
            Download
          </Button>
          <Button
            render={
              <a href={githubUrl} rel="noreferrer" target="_blank" />
            }
            size="sm"
          >
            <ExternalLink aria-hidden="true" />
            Open GitHub
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
