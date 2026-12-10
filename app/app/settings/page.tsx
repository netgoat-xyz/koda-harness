"use client";

import {
  CircleAlert,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ModelChoiceList, type ModelChoice } from "@/components/ai/model-choice-list";
import { modelDisplayName } from "@/lib/model-display";
import { contextWindowFor } from "@/lib/ai/context";
import { SecureInput } from "@/components/ai/secure-input";
import { SkillManager } from "@/components/skills/skill-manager";
import { apiRequest } from "@/lib/api";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/ui/number-field";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import {
  addCustomProvider,
  deleteProvider,
  discoverEndpointModels,
  fetchProviders,
  fetchWebSearchStatus,
  saveSettings,
  testProvider,
  testWebSearch,
  updateProvider,
  type WebSearchStatus,
} from "@/lib/ai-client";
import { TOOL_CATALOG } from "@/lib/ai/tool-catalog";
import type {
  AppSettings,
  AuxiliaryModelRef,
  ProviderKind,
  ProviderView,
  ReasoningEffort,
  RuntimeSettings,
  WebSearchProvider,
} from "@/lib/ai/types";
import { cn } from "@/lib/utils";

const EFFORT_OPTIONS: Array<{ value: ReasoningEffort; label: string }> = [
  { value: "off", label: "Off" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "max", label: "Max" },
];

const NAV: Array<{ id: string; label: string }> = [
  { id: "defaults", label: "Defaults" },
  { id: "models", label: "Media & memory" },
  { id: "providers", label: "Providers" },
  { id: "tools", label: "Tools" },
  { id: "skills", label: "Skills" },
  { id: "backend", label: "Backend" },
];

const WEB_SEARCH_OPTIONS = [
  { label: "Auto · Exa when available", value: "auto" },
  { label: "Exa only", value: "exa" },
  { label: "DuckDuckGo only", value: "duckduckgo" },
] as const;

type ProviderDraft = {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  keyAction: "keep" | "set" | "clear";
  hasKey: boolean;
  keySource: ProviderView["keySource"];
  keyHint?: string;
  envKeys: string[];
  modelsText: string;
  defaultModel: string;
  headersText: string;
  custom: boolean;
  local: boolean;
};

type CustomProviderDraft = {
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  models: ModelChoice[];
  defaultModel: string;
};

function emptyCustomProvider(): CustomProviderDraft {
  return {
    name: "",
    kind: "openai",
    baseUrl: "",
    apiKey: "",
    models: [],
    defaultModel: "",
  };
}

function providerDraft(provider: ProviderView): ProviderDraft {
  return {
    id: provider.id,
    name: provider.name,
    kind: provider.kind,
    enabled: provider.enabled,
    baseUrl: provider.settings.baseUrl,
    apiKey: "",
    keyAction: "keep",
    hasKey: provider.hasApiKey,
    keySource: provider.keySource,
    keyHint: provider.keyHint,
    envKeys: provider.envKeys,
    modelsText: provider.models.join("\n"),
    defaultModel: provider.defaultModel,
    headersText: "",
    custom: provider.custom,
    local: provider.local,
  };
}

function splitLines(value: string) {
  return [
    ...new Set(
      value
        .split(/\r?\n|,/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
}

function parseHeaders(value: string): Record<string, string> | undefined {
  if (!value.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Extra headers must be valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Extra headers must be a JSON object.");
  }
  const headers: Record<string, string> = {};
  for (const [key, headerValue] of Object.entries(parsed)) {
    if (typeof headerValue !== "string") {
      throw new Error("Header values must be strings.");
    }
    if (key.trim()) headers[key.trim()] = headerValue;
  }
  return headers;
}

/* ------------------------- ledger primitives ------------------------- */

type Tone = "ok" | "warn" | "info" | "off";

function Dot({ tone = "off", className }: { tone?: Tone; className?: string }) {
  const color =
    tone === "ok"
      ? "bg-success"
      : tone === "warn"
        ? "bg-warning"
        : tone === "info"
          ? "bg-info"
          : "bg-muted-foreground/40";
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-1.5 shrink-0 rounded-full", color, className)}
    />
  );
}

function Ledger({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "gap-0 divide-y divide-border/60 overflow-hidden rounded-xl bg-card/40 shadow-none",
        className,
      )}
    >
      {children}
    </Card>
  );
}

function Row({
  label,
  hint,
  htmlFor,
  wide = false,
  children,
  className,
}: {
  label: string;
  hint?: React.ReactNode;
  htmlFor?: string;
  wide?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-4 py-3.5 sm:px-5", className)}>
      <div
        className={cn(
          "flex flex-col gap-2.5",
          !wide && "sm:flex-row sm:items-center sm:justify-between sm:gap-8",
        )}
      >
        <div className="min-w-0 sm:max-w-md">
          {htmlFor ? (
            <label
              className="text-[13px] font-medium text-foreground"
              htmlFor={htmlFor}
            >
              {label}
            </label>
          ) : (
            <p className="text-[13px] font-medium text-foreground">{label}</p>
          )}
          {hint ? (
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </div>
        <div className={cn("min-w-0", wide ? "w-full" : "w-full sm:w-72 sm:shrink-0")}>
          {children}
        </div>
      </div>
    </div>
  );
}

function Section({
  id,
  index,
  title,
  description,
  action,
  children,
}: {
  id: string;
  index: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="scroll-mt-24" id={id}>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground/50">
              {index}
            </span>
            <h2 className="text-[16px] font-semibold tracking-tight">{title}</h2>
          </div>
          <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

function GroupLabel({
  children,
  count,
}: {
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <p className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/70">
      {children}
      {count !== undefined ? (
        <span className="tabular-nums text-muted-foreground/50">{count}</span>
      ) : null}
    </p>
  );
}

function AuxModelField({
  id,
  label,
  description,
  value,
  usable,
  modelNames,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  value: AuxiliaryModelRef;
  usable: ProviderView[];
  modelNames: Record<string, string>;
  onChange: (next: AuxiliaryModelRef) => void;
}) {
  const provider = usable.find((item) => item.id === value.providerId);
  const options = provider
    ? provider.models
    : [...new Set(usable.flatMap((item) => item.models))];
  return (
    <Row label={label} hint={description}>
      <div className="flex flex-col gap-2">
        <Select
          items={usable.map((item) => ({ label: item.name, value: item.id }))}
          onValueChange={(next) => {
            const providerId = (next as { value?: string } | null)?.value;
            if (!providerId) return;
            const nextProvider = usable.find((item) => item.id === providerId);
            onChange({
              providerId,
              model:
                nextProvider?.defaultModel || nextProvider?.models[0] || "",
            });
          }}
          value={
            usable
              .map((item) => ({ label: item.name, value: item.id }))
              .find((item) => item.value === value.providerId) ?? null
          }
        >
          <SelectTrigger aria-label={`${label} provider`} id={`${id}-provider`}>
            <SelectValue placeholder="Provider" />
          </SelectTrigger>
          <SelectPopup>
            {usable.map((item) => (
              <SelectItem key={item.id} value={{ label: item.name, value: item.id }}>
                {item.name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <div>
          <Input
            aria-label={`${label} model id`}
            id={`${id}-model`}
            list={`${id}-options`}
            onChange={(event) => onChange({ ...value, model: event.target.value })}
            placeholder="Model id"
            value={value.model}
          />
          <datalist id={`${id}-options`}>
            {options.map((model) => (
              <option
                key={model}
                label={modelDisplayName(model, modelNames)}
                value={model}
              />
            ))}
          </datalist>
          {value.model ? (
            <p className="mt-1 font-mono text-[10px] text-muted-foreground/60">
              {modelDisplayName(value.model, modelNames)}
            </p>
          ) : null}
        </div>
      </div>
    </Row>
  );
}

function providerStatus(provider: ProviderView): { label: string; tone: Tone } {
  if (provider.local && provider.enabled && !provider.available) {
    return { label: "offline", tone: "warn" };
  }
  if (provider.configured) return { label: "connected", tone: "ok" };
  if (provider.enabled) return { label: "needs key", tone: "warn" };
  return { label: "disabled", tone: "off" };
}

function keyLabel(provider: ProviderView) {
  switch (provider.keySource) {
    case "environment":
      return `key from ${provider.envKeys[0] ?? "environment"}`;
    case "settings":
      return `key saved ${provider.keyHint ?? ""}`.trim();
    case "not-needed":
      return "no key needed";
    default:
      return "no key saved";
  }
}

function ProviderRow({
  provider,
  onConfigure,
}: {
  provider: ProviderView;
  onConfigure: () => void;
}) {
  const status = providerStatus(provider);
  const host = provider.baseUrl.replace(/^https?:\/\//, "");
  return (
    <div className="flex items-center gap-3.5 px-4 py-3 sm:px-5">
      <Dot tone={status.tone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 className="text-[13px] font-medium">{provider.name}</h3>
          {provider.custom ? (
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/60">
              custom
            </span>
          ) : null}
          <span className="font-mono text-[9.5px] text-muted-foreground/70">
            {status.label}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
          {provider.description}
        </p>
        <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/60">
          {provider.models.length} models · {host} · {keyLabel(provider)}
        </p>
      </div>
      <Button onClick={onConfigure} size="sm" variant="outline">
        Configure
      </Button>
    </div>
  );
}

function ProviderGroup({
  title,
  providers,
  onConfigure,
}: {
  title: string;
  providers: ProviderView[];
  onConfigure: (provider: ProviderView) => void;
}) {
  if (!providers.length) return null;
  return (
    <div>
      <GroupLabel count={providers.length}>{title}</GroupLabel>
      <Ledger>
        {providers.map((provider) => (
          <ProviderRow
            key={provider.id}
            onConfigure={() => onConfigure(provider)}
            provider={provider}
          />
        ))}
      </Ledger>
    </div>
  );
}

function BackendRow({
  title,
  body,
  tags,
}: {
  title: string;
  body: string;
  tags: string[];
}) {
  return (
    <div className="grid gap-1.5 px-4 py-3.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6 sm:px-5">
      <h3 className="text-[13px] font-medium">{title}</h3>
      <div>
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">{body}</p>
        <p className="mt-1.5 font-mono text-[10px] text-muted-foreground/60">
          {tags.join(" · ")}
        </p>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [active, setActive] = useState<string>(NAV[0].id);
  const [draft, setDraft] = useState<ProviderDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");
  const [draftError, setDraftError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState<CustomProviderDraft>(emptyCustomProvider);
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const lastProbe = useRef("");
  const [webStatus, setWebStatus] = useState<WebSearchStatus | null>(null);
  const [testingSearch, setTestingSearch] = useState(false);
  const [searchTest, setSearchTest] = useState("");
  const [reindexing, setReindexing] = useState(false);
  const [reindexResult, setReindexResult] = useState("");

  // syncSettings=false refreshes providers without discarding unsaved edits
  const load = useCallback(async (syncSettings = true) => {
    try {
      const bundle = await fetchProviders();
      setProviders(bundle.providers);
      if (syncSettings) {
        setSettings(bundle.app);
        setSaved(bundle.app);
      }
      const status = await fetchWebSearchStatus().catch(() => null);
      setWebStatus(status);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load providers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial data load; the state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Highlight the section currently in view
  useEffect(() => {
    if (loading) return;
    const targets = NAV.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [loading]);

  const usable = providers.filter(
    (provider) => provider.enabled && (provider.configured || provider.available),
  );
  const effectiveProviderId =
    settings?.defaultProviderId && usable.some((provider) => provider.id === settings.defaultProviderId)
      ? settings.defaultProviderId
      : usable[0]?.id ?? "";
  const currentDefaultProvider = usable.find((provider) => provider.id === effectiveProviderId);
  const effectiveModel =
    settings?.defaultModel ||
    currentDefaultProvider?.defaultModel ||
    currentDefaultProvider?.models[0] ||
    "";
  const defaultModelOptions = currentDefaultProvider
    ? currentDefaultProvider.models
    : [...new Set(usable.flatMap((provider) => provider.models))];

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

  function patchSettings(patch: Partial<AppSettings>) {
    setSettings((current) => (current ? { ...current, ...patch } : current));
  }

  function patchRuntime(patch: Partial<RuntimeSettings>) {
    const current = settings?.runtime ?? {
      timezone: "",
      locale: "",
      location: "",
    };
    patchSettings({ runtime: { ...current, ...patch } });
  }

  function patchAux(key: "embeddingModel" | "describeModel", next: AuxiliaryModelRef) {
    patchSettings({ [key]: next });
  }

  async function reindexMemories() {
    setReindexing(true);
    setReindexResult("");
    try {
      const data = await apiRequest<{ embedded: number; total: number; skipped: number }>(
        "/api/memories/embeddings",
        { method: "POST" },
      );
      const message = `${data.embedded} of ${data.total} memories embedded${
        data.skipped ? ` · ${data.skipped} skipped` : ""
      }.`;
      setReindexResult(message);
      toastManager.add({
        title: "Memory index refreshed",
        description: message,
        type: "success",
      });
    } catch (cause) {
      setReindexResult(
        cause instanceof Error ? cause.message : "Could not refresh the index.",
      );
    } finally {
      setReindexing(false);
    }
  }

  async function persistDefaults() {
    if (!settings) return;
    setSavingDefaults(true);
    try {
      const data = await saveSettings({
        defaultProviderId: effectiveProviderId,
        defaultModel: effectiveModel,
        defaultEffort: settings.defaultEffort,
        toolPermissions: settings.toolPermissions,
        webSearch: settings.webSearch,
        runtime: settings.runtime,
        modelNames: settings.modelNames,
        contextLimits: settings.contextLimits,
        systemPrompt: settings.systemPrompt,
        temperature: settings.temperature,
        embeddingModel: settings.embeddingModel,
        describeModel: settings.describeModel,
      });
      setSettings(data.settings);
      setSaved(data.settings);
      setError("");
      toastManager.add({
        title: "Settings saved",
        description: "New chats will use these settings.",
        type: "success",
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save settings.");
    } finally {
      setSavingDefaults(false);
    }
  }

  async function runSearchTest() {
    setTestingSearch(true);
    setSearchTest("");
    try {
      const result = await testWebSearch("latest Next.js release");
      const first = result.results[0];
      setSearchTest(
        `${result.engine === "exa" ? "Exa" : "DuckDuckGo"} · ${result.results.length} result${
          result.results.length === 1 ? "" : "s"
        }${first ? ` · “${first.title}”` : ""}`,
      );
    } catch (cause) {
      setSearchTest(
        cause instanceof Error ? cause.message : "Could not reach web search.",
      );
    } finally {
      setTestingSearch(false);
    }
  }

  function openProvider(provider: ProviderView) {
    setDraft(providerDraft(provider));
    setDraftError("");
    setTestResult("");
    setConfirmDelete(false);
  }

  async function runTest() {
    if (!draft) return;
    const baseUrl = draft.baseUrl.trim();
    if (!baseUrl) {
      setDraftError("Enter a base URL before testing.");
      return;
    }
    setTesting(true);
    setDraftError("");
    setTestResult("");
    try {
      const result = await testProvider(draft.id, {
        baseUrl,
        ...(draft.defaultModel.trim() ? { model: draft.defaultModel.trim() } : {}),
        ...(draft.keyAction === "set" && draft.apiKey.trim()
          ? { apiKey: draft.apiKey.trim() }
          : {}),
      });
      if (!result.ok) {
        setDraftError(result.error ?? "Could not reach the provider.");
        return;
      }
      if (result.names && Object.keys(result.names).length && settings) {
        const merged = { ...settings.modelNames, ...result.names };
        await saveSettings({ modelNames: merged });
        setSettings((current) =>
          current ? { ...current, modelNames: merged } : current,
        );
      }
      if (result.models.length) {
        setDraft((current) =>
          current
            ? {
                ...current,
                modelsText: result.models.join("\n"),
                defaultModel: result.models.includes(current.defaultModel)
                  ? current.defaultModel
                  : (result.provider?.defaultModel ?? result.models[0]),
              }
            : current,
        );
      }
      setTestResult(
        result.models.length
          ? `Connected in ${result.latencyMs} ms · ${result.models.length} model${
              result.models.length === 1 ? "" : "s"
            } found. Save to apply.`
          : `Connected in ${result.latencyMs} ms.`,
      );
    } catch (cause) {
      setDraftError(
        cause instanceof Error ? cause.message : "Could not reach the provider.",
      );
    } finally {
      setTesting(false);
    }
  }

  const probeModels = useCallback(
    async (force = false) => {
      const baseUrl = custom.baseUrl.trim();
      if (!/^https?:\/\/\S+/i.test(baseUrl)) return;
      const key = `${custom.kind}|${baseUrl}|${custom.apiKey.trim()}`;
      if (!force && key === lastProbe.current) return;
      lastProbe.current = key;
      setDiscovering(true);
      setDiscoverError("");
      try {
        const data = await discoverEndpointModels({
          kind: custom.kind,
          baseUrl,
          ...(custom.apiKey.trim() ? { apiKey: custom.apiKey.trim() } : {}),
        });
        setCustom((current) => {
          const previous = new Map(current.models.map((model) => [model.id, model]));
          const discovered = data.models.map((id) => ({
            id,
            name: data.names[id] || previous.get(id)?.name || "",
            selected: previous.get(id)?.selected ?? true,
          }));
          // Keep ids added by hand even if the endpoint does not list them.
          for (const model of current.models) {
            if (!data.models.includes(model.id)) discovered.push(model);
          }
          const defaultModel =
            current.defaultModel && data.models.includes(current.defaultModel)
              ? current.defaultModel
              : (discovered.find((model) => model.selected)?.id ?? "");
          return { ...current, models: discovered, defaultModel };
        });
      } catch (cause) {
        setDiscoverError(
          cause instanceof Error ? cause.message : "Could not fetch models.",
        );
      } finally {
        setDiscovering(false);
      }
    },
    [custom.apiKey, custom.baseUrl, custom.kind],
  );

  // Pull the model list automatically once the endpoint URL is usable.
  useEffect(() => {
    if (!customOpen || !/^https?:\/\/\S+/i.test(custom.baseUrl.trim())) return;
    const timer = window.setTimeout(() => void probeModels(), 500);
    return () => window.clearTimeout(timer);
  }, [customOpen, custom.baseUrl, custom.apiKey, custom.kind, probeModels]);

  async function saveDraft() {
    if (!draft) return;
    const baseUrl = draft.baseUrl.trim();
    if (!baseUrl) {
      setDraftError("Base URL is required.");
      return;
    }
    setSavingDraft(true);
    setDraftError("");
    try {
      const models = splitLines(draft.modelsText);
      const headers = parseHeaders(draft.headersText);
      await updateProvider(draft.id, {
        enabled: draft.enabled,
        baseUrl,
        models,
        defaultModel: draft.defaultModel.trim() || models[0] || "",
        ...(draft.keyAction === "set" && draft.apiKey.trim()
          ? { apiKey: draft.apiKey.trim() }
          : draft.keyAction === "clear"
            ? { apiKey: null }
            : {}),
        ...(headers ? { headers } : {}),
      });
      setDraft(null);
      toastManager.add({
        title: "Provider saved",
        description: `${draft.name} is ready to use.`,
        type: "success",
      });
      await load(false);
    } catch (cause) {
      setDraftError(
        cause instanceof Error ? cause.message : "Could not save the provider.",
      );
    } finally {
      setSavingDraft(false);
    }
  }

  async function removeDraftProvider() {
    if (!draft) return;
    setSavingDraft(true);
    try {
      await deleteProvider(draft.id);
      setConfirmDelete(false);
      setDraft(null);
      toastManager.add({
        title: "Provider removed",
        description: `${draft.name} and its saved key were deleted.`,
        type: "success",
      });
      await load(false);
    } catch (cause) {
      setConfirmDelete(false);
      setDraftError(
        cause instanceof Error ? cause.message : "Could not remove the provider.",
      );
    } finally {
      setSavingDraft(false);
    }
  }

  async function addCustom() {
    const name = custom.name.trim();
    const baseUrl = custom.baseUrl.trim();
    if (!name || !baseUrl) {
      setCustomError("Name and base URL are required.");
      return;
    }
    const models = custom.models
      .filter((model) => model.selected)
      .map((model) => model.id);
    if (!models.length) {
      setCustomError("Select at least one model for this endpoint.");
      return;
    }
    setCustomBusy(true);
    setCustomError("");
    try {
      await addCustomProvider({
        name,
        kind: custom.kind,
        baseUrl,
        models,
        defaultModel: custom.defaultModel.trim() || models[0],
        apiKey: custom.apiKey.trim() || undefined,
      });
      const names = Object.fromEntries(
        custom.models
          .filter((model) => model.name && model.name !== model.id)
          .map((model) => [model.id, model.name]),
      );
      if (Object.keys(names).length) {
        const merged = { ...(settings?.modelNames ?? {}), ...names };
        await saveSettings({ modelNames: merged });
        setSettings((current) => (current ? { ...current, modelNames: merged } : current));
      }
      setCustomOpen(false);
      setCustom(emptyCustomProvider());
      lastProbe.current = "";
      toastManager.add({
        title: "Provider added",
        description: `${models.length} model${models.length === 1 ? "" : "s"} ready to use.`,
        type: "success",
      });
      await load(false);
    } catch (cause) {
      setCustomError(
        cause instanceof Error ? cause.message : "Could not add the provider.",
      );
    } finally {
      setCustomBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-3 w-32 animate-pulse rounded bg-muted" />
        <div className="mt-3 h-7 w-44 animate-pulse rounded bg-muted" />
        <div className="mt-2 h-4 w-80 animate-pulse rounded bg-muted" />
        <div className="mt-8 grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="hidden flex-col gap-2 lg:flex">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div className="h-6 animate-pulse rounded bg-muted" key={item} />
            ))}
          </div>
          <div className="flex flex-col gap-4">
            <div className="h-52 animate-pulse rounded-xl border border-border/60 bg-card/40" />
            <div className="h-40 animate-pulse rounded-xl border border-border/60 bg-card/40" />
          </div>
        </div>
      </div>
    );
  }

  const localProviders = providers.filter((provider) => provider.local);
  const hostedProviders = providers.filter((provider) => !provider.local);
  const toolsOn = TOOL_CATALOG.filter(
    (tool) => settings?.toolPermissions?.[tool.name] !== false,
  ).length;
  const auxOn = [settings?.embeddingModel, settings?.describeModel].filter(
    (model) => model?.providerId && model?.model,
  ).length;
  const railMeta: Record<string, string | undefined> = {
    models: auxOn ? `${auxOn} set` : undefined,
    providers: `${usable.length}/${providers.length}`,
    tools: `${toolsOn}/${TOOL_CATALOG.length}`,
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-8 sm:px-6 lg:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-border/60 pb-6">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">
            Workspace configuration
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
            Choose which models Koda uses and what it is allowed to do.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Dot tone={usable.length ? "ok" : "off"} />
            {usable.length} ready
          </span>
          <span className="tabular-nums">{toolsOn} tools on</span>
          {dirty ? (
            <span className="flex items-center gap-1.5 text-warning-foreground">
              <Dot tone="warn" />
              unsaved
            </span>
          ) : null}
        </div>
      </header>

      {error ? (
        <p className="mb-6 flex items-start gap-2 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2.5 text-sm text-destructive-foreground">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {/* Small screens: horizontal section index */}
      <nav
        aria-label="Settings sections"
        className="sticky top-0 z-10 -mx-4 mb-8 flex gap-4 overflow-x-auto border-b border-border/60 bg-background/85 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden"
      >
        {NAV.map((item, index) => (
          <a
            className={cn(
              "shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors",
              active === item.id
                ? "text-foreground"
                : "text-muted-foreground/70 hover:text-foreground",
            )}
            href={`#${item.id}`}
            key={item.id}
          >
            {String(index + 1).padStart(2, "0")} {item.label}
          </a>
        ))}
      </nav>

      <div className="grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav aria-label="Settings sections" className="sticky top-8 flex flex-col gap-0.5">
            {NAV.map((item, index) => (
              <a
                aria-current={active === item.id ? "true" : undefined}
                className={cn(
                  "relative flex items-center gap-2.5 rounded-md py-1.5 pl-3 pr-2 text-[13px] transition-colors",
                  active === item.id
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                href={`#${item.id}`}
                key={item.id}
              >
                {active === item.id ? (
                  <span className="absolute inset-y-1 left-0 w-px bg-foreground" />
                ) : null}
                <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/50">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="flex-1">{item.label}</span>
                {railMeta[item.id] ? (
                  <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/50">
                    {railMeta[item.id]}
                  </span>
                ) : null}
              </a>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-col gap-12">
          <Section
            description="Used when a new chat or agent starts. Any conversation can override the model."
            id="defaults"
            index="01"
            title="Defaults"
          >
            <Ledger>
              <Row htmlFor="default-provider" label="Provider">
                <Select
                  items={usable.map((provider) => ({ label: provider.name, value: provider.id }))}
                  onValueChange={(next) => {
                    const id = (next as { value?: string } | null)?.value;
                    if (!id) return;
                    const provider = usable.find((item) => item.id === id);
                    patchSettings({
                      defaultProviderId: id,
                      defaultModel: provider?.defaultModel || provider?.models[0] || "",
                    });
                  }}
                  value={
                    usable
                      .map((provider) => ({ label: provider.name, value: provider.id }))
                      .find((item) => item.value === effectiveProviderId) ?? null
                  }
                >
                  <SelectTrigger id="default-provider">
                    <SelectValue placeholder="Choose a provider" />
                  </SelectTrigger>
                  <SelectPopup>
                    {usable.map((provider) => (
                      <SelectItem key={provider.id} value={{ label: provider.name, value: provider.id }}>
                        {provider.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </Row>
              <Row
                hint={
                  effectiveModel
                    ? `Displayed as ${modelDisplayName(effectiveModel, settings?.modelNames ?? {})}.`
                    : "Model id from the selected provider."
                }
                htmlFor="default-model"
                label="Model"
              >
                <Input
                  id="default-model"
                  list="default-model-options"
                  onChange={(event) => patchSettings({ defaultModel: event.target.value })}
                  placeholder="Model id"
                  value={effectiveModel}
                />
                <datalist id="default-model-options">
                  {defaultModelOptions.map((model) => (
                    <option
                      key={model}
                      label={modelDisplayName(model, settings?.modelNames ?? {})}
                      value={model}
                    />
                  ))}
                </datalist>
              </Row>
              <Row
                hint="Tokens available to this model. The context meter and automatic compaction use this limit."
                label="Context window"
              >
                <NumberField
                  id="default-context"
                  min={2000}
                  onValueChange={(value) => {
                    if (!effectiveModel || value == null) return;
                    patchSettings({
                      contextLimits: {
                        ...(settings?.contextLimits ?? {}),
                        [effectiveModel]: Math.max(2000, Math.floor(value)),
                      },
                    });
                  }}
                  step={1000}
                  value={
                    effectiveModel
                      ? (settings?.contextLimits?.[effectiveModel] ??
                        contextWindowFor(effectiveModel, settings?.contextLimits ?? {}))
                      : null
                  }
                >
                  <NumberFieldGroup>
                    <NumberFieldDecrement />
                    <NumberFieldInput aria-label="Context window" />
                    <NumberFieldIncrement />
                  </NumberFieldGroup>
                </NumberField>
              </Row>
              <Row
                hint="How long the model thinks before it answers."
                htmlFor="default-effort"
                label="Reasoning effort"
              >
                <Select
                  items={EFFORT_OPTIONS}
                  onValueChange={(next) => {
                    const value = (next as { value?: ReasoningEffort } | null)?.value;
                    if (value) patchSettings({ defaultEffort: value });
                  }}
                  value={EFFORT_OPTIONS.find((option) => option.value === settings?.defaultEffort) ?? null}
                >
                  <SelectTrigger id="default-effort">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {EFFORT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </Row>
              <Row
                hint="Lower is more focused. Higher is more varied."
                label="Temperature"
              >
                <div className="flex items-center gap-3">
                  <Slider
                    className="flex-1"
                    getAriaLabel={() => "Temperature"}
                    max={2}
                    min={0}
                    onValueChange={(value) =>
                      patchSettings({
                        temperature: Array.isArray(value) ? value[0] : value,
                      })
                    }
                    step={0.1}
                    value={settings?.temperature ?? 0.7}
                  />
                  <span className="w-9 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted-foreground">
                    {(settings?.temperature ?? 0.7).toFixed(1)}
                  </span>
                </div>
              </Row>
              <Row
                hint="Added to Koda's base prompt for every chat and agent."
                htmlFor="workspace-instructions"
                label="Workspace instructions"
                wide
              >
                <Textarea
                  id="workspace-instructions"
                  onChange={(event) => patchSettings({ systemPrompt: event.target.value })}
                  placeholder="Always answer with a short plan first…"
                  rows={4}
                  value={settings?.systemPrompt ?? ""}
                />
              </Row>
            </Ledger>

            <div className="mt-6">
              <GroupLabel>Runtime context</GroupLabel>
              <p className="-mt-1 mb-2 text-[11.5px] leading-relaxed text-muted-foreground">
                Injected into the built-in system prompt as date, time, locale,
                timezone, location, and language.
              </p>
              <Ledger>
                <Row hint="IANA name. Overrides request hints." htmlFor="rt-timezone" label="Timezone">
                  <Input
                    id="rt-timezone"
                    onChange={(event) => patchRuntime({ timezone: event.target.value })}
                    placeholder="Europe/Berlin"
                    value={settings?.runtime?.timezone ?? ""}
                  />
                </Row>
                <Row hint="Used for dates and language detection." htmlFor="rt-locale" label="Locale">
                  <Input
                    id="rt-locale"
                    onChange={(event) => patchRuntime({ locale: event.target.value })}
                    placeholder="en-US"
                    value={settings?.runtime?.locale ?? ""}
                  />
                </Row>
                <Row hint="Leave empty to keep it private." htmlFor="rt-location" label="Location">
                  <Input
                    id="rt-location"
                    onChange={(event) => patchRuntime({ location: event.target.value })}
                    placeholder="Berlin, Germany"
                    value={settings?.runtime?.location ?? ""}
                  />
                </Row>
              </Ledger>
            </div>
          </Section>

          <Section
            description="Optional helpers for work the chat model cannot do itself. Both stay off until you pick a model."
            id="models"
            index="02"
            title="Media & memory"
          >
            <Ledger>
              <AuxModelField
                description="Embeds saved memories so search can match meaning, not only keywords."
                id="aux-embedding"
                label="Embedding model"
                modelNames={settings?.modelNames ?? {}}
                onChange={(next) => patchAux("embeddingModel", next)}
                usable={usable}
                value={settings?.embeddingModel ?? { providerId: "", model: "" }}
              />
              <AuxModelField
                description="Describes attached images and transcribes audio, then passes the text to the chat model. Use this when your main model cannot read media."
                id="aux-describe"
                label="Describe & transcribe model"
                modelNames={settings?.modelNames ?? {}}
                onChange={(next) => patchAux("describeModel", next)}
                usable={usable}
                value={settings?.describeModel ?? { providerId: "", model: "" }}
              />
              <Row
                hint="Re-embed saved memories after changing the embedding model. Keyword search keeps working without it."
                label="Memory embedding index"
              >
                <div className="flex flex-col items-start gap-1.5 sm:items-end">
                  <Button
                    disabled={!usable.length || reindexing}
                    loading={reindexing}
                    onClick={() => void reindexMemories()}
                    size="sm"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" />
                    Re-embed memories
                  </Button>
                  {reindexResult ? (
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {reindexResult}
                    </p>
                  ) : null}
                </div>
              </Row>
            </Ledger>
          </Section>

          <Section
            action={
              <Button onClick={() => void load(false)} size="sm" variant="ghost">
                <RefreshCw aria-hidden="true" />
                Refresh
              </Button>
            }
            description="Local endpoints are checked when the page loads. Hosted providers need an API key."
            id="providers"
            index="03"
            title="Providers"
          >
            <div className="flex flex-col gap-5">
              <ProviderGroup onConfigure={openProvider} providers={localProviders} title="On this device" />
              <ProviderGroup onConfigure={openProvider} providers={hostedProviders} title="Hosted" />
              <button
                className="flex w-full items-center gap-3 rounded-xl border border-dashed border-border/70 px-4 py-3 text-left transition-colors hover:bg-accent/30 sm:px-5"
                onClick={() => setCustomOpen(true)}
                type="button"
              >
                <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="text-[13px] font-medium">Add a custom endpoint</span>
                <span className="hidden text-[11.5px] text-muted-foreground sm:inline">
                  Any OpenAI-compatible or Anthropic Messages base URL.
                </span>
              </button>
            </div>
          </Section>

          <Section
            description="Turn off an individual tool to keep it out of conversations. Memories save immediately; file changes need your approval."
            id="tools"
            index="04"
            title="Tools"
          >
            <Ledger>
              {TOOL_CATALOG.map((tool) => {
                const enabled = settings?.toolPermissions?.[tool.name] !== false;
                return (
                  <div
                    className={cn(
                      "flex items-center gap-4 px-4 py-3 sm:px-5",
                      !enabled && "opacity-55",
                    )}
                    key={tool.name}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <p className="text-[13px] font-medium">{tool.title}</p>
                        <span className="font-mono text-[9.5px] text-muted-foreground/50">
                          {tool.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                        {tool.description}
                      </p>
                    </div>
                    <Switch
                      aria-label={`Enable ${tool.title}`}
                      checked={enabled}
                      onCheckedChange={(checked) =>
                        patchSettings({
                          toolPermissions: { ...(settings?.toolPermissions ?? {}), [tool.name]: checked },
                        })
                      }
                    />
                  </div>
                );
              })}
            </Ledger>

            <div className="mt-6">
              <GroupLabel>Web search</GroupLabel>
              <Ledger>
                <Row
                  hint={
                    webStatus?.exaConfigured
                      ? "EXA_API_KEY is set on the server. Searches use Exa unless you choose the public fallback."
                      : "No EXA_API_KEY found. Searches use a public DuckDuckGo fallback. Add the key to the server environment to enable Exa."
                  }
                  label="Search engine"
                  wide
                >
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <Select
                      items={WEB_SEARCH_OPTIONS.map((option) => ({
                        label: option.label,
                        value: option.value,
                      }))}
                      onValueChange={(next) => {
                        const value = (next as { value?: WebSearchProvider } | null)?.value;
                        if (value) patchSettings({ webSearch: { provider: value } });
                      }}
                      value={
                        WEB_SEARCH_OPTIONS.map((option) => ({
                          label: option.label,
                          value: option.value,
                        })).find(
                          (item) => item.value === (settings?.webSearch?.provider ?? "auto"),
                        ) ?? null
                      }
                    >
                      <SelectTrigger className="min-w-52">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        {WEB_SEARCH_OPTIONS.map((option) => (
                          <SelectItem
                            key={option.value}
                            value={{ label: option.label, value: option.value }}
                          >
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    <Button
                      loading={testingSearch}
                      onClick={() => void runSearchTest()}
                      size="sm"
                      variant="outline"
                    >
                      <Search aria-hidden="true" />
                      Test
                    </Button>
                  </div>
                </Row>
                {searchTest ? (
                  <div className="px-4 py-2.5 sm:px-5">
                    <p className="font-mono text-[10.5px] leading-relaxed text-muted-foreground">
                      {searchTest}
                    </p>
                  </div>
                ) : null}
              </Ledger>
            </div>
          </Section>

          <Section
            description="Reusable workflows installed on this machine or added in the workspace. Agents list and load them on demand, so a large skill library does not consume every prompt. Enable the Skills tool under Tools to expose them."
            id="skills"
            index="05"
            title="Skills"
          >
            <SkillManager />
          </Section>

          <Section
            description="Storage and keys are handled on the server. There is nothing to configure here."
            id="backend"
            index="06"
            title="Backend"
          >
            <Ledger>
              <BackendRow
                body="Chats, agents, memories, and proposals live in managed storage. Database details are never exposed in the app."
                tags={["Managed storage", "Server-only keys", "Encrypted transit"]}
                title="Storage"
              />
              <BackendRow
                body="Koda can turn a complex answer into a small interface: charts, tables, plans, forms, and agent activity. Interfaces are declarative, typed, and validated; custom components run only inside a sandbox."
                tags={["Components", "Forms", "Actions", "Sandboxed"]}
                title="Interfaces"
              />
            </Ledger>
          </Section>
        </div>
      </div>

      {/* One save bar for defaults and tool permissions */}
      {dirty ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border/70 bg-popover/95 py-2 pl-4 pr-2 shadow-lg backdrop-blur">
            <Dot tone="warn" />
            <p className="me-1 text-[12.5px] text-muted-foreground">Unsaved changes</p>
            <Button onClick={() => setSettings(saved)} size="sm" variant="ghost">
              Discard
            </Button>
            <Button loading={savingDefaults} onClick={() => void persistDefaults()} size="sm">
              Save changes
            </Button>
          </div>
        </div>
      ) : null}

      {/* Configure provider */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setDraft(null);
            setDraftError("");
            setTestResult("");
            setConfirmDelete(false);
          }
        }}
        open={Boolean(draft)}
      >
        <DialogPopup>
          {draft ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                void saveDraft();
              }}
            >
              <DialogHeader>
                <DialogTitle>{draft.name}</DialogTitle>
                <DialogDescription>
                  {draft.kind === "anthropic"
                    ? "Anthropic Messages API."
                    : "OpenAI-compatible chat completions."}{" "}
                  {draft.custom ? "Custom endpoint." : "Built-in adapter."}
                </DialogDescription>
              </DialogHeader>
              <DialogPanel className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
                <Ledger>
                  <Row hint="Show this provider in model pickers." label="Enabled">
                    <div className="flex sm:justify-end">
                      <Switch
                        aria-label="Enable provider"
                        checked={draft.enabled}
                        onCheckedChange={(checked) =>
                          setDraft((current) =>
                            current ? { ...current, enabled: checked } : current,
                          )
                        }
                      />
                    </div>
                  </Row>
                  <Row hint="Usually the endpoint that ends in /v1." htmlFor="provider-base" label="Base URL">
                    <Input
                      id="provider-base"
                      onChange={(event) =>
                        setDraft((current) =>
                          current ? { ...current, baseUrl: event.target.value } : current,
                        )
                      }
                      placeholder="https://api.example.com/v1"
                      value={draft.baseUrl}
                    />
                  </Row>
                  <div className="px-4 py-3.5 sm:px-5">
                    <SecureInput
                      hint={
                        draft.hasKey && draft.keyAction === "keep"
                          ? `A key is already saved${
                              draft.keyHint ? ` (${draft.keyHint})` : ""
                            }${
                              draft.keySource === "environment"
                                ? " from the environment"
                                : ""
                            }. Type a new key to replace it.`
                          : draft.envKeys.length
                            ? `Optional. The server also checks ${draft.envKeys.join(", ")}.`
                            : "Stored server-side. Sent only to this provider."
                      }
                      label="API key"
                      onChange={(apiKey) =>
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                apiKey,
                                keyAction: apiKey ? "set" : current.keyAction,
                                hasKey: apiKey ? true : current.hasKey,
                              }
                            : current,
                        )
                      }
                      placeholder={
                        draft.hasKey && draft.keyAction === "keep"
                          ? "•••••••• (leave blank to keep)"
                          : "sk-…"
                      }
                      value={draft.apiKey}
                    />
                    {draft.hasKey && draft.keySource === "settings" ? (
                      <div className="mt-1.5 flex justify-end">
                        <Button
                          onClick={() =>
                            setDraft((current) =>
                              current
                                ? {
                                    ...current,
                                    apiKey: "",
                                    keyAction: "clear",
                                    hasKey: false,
                                  }
                                : current,
                            )
                          }
                          size="xs"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2 aria-hidden="true" />
                          Remove saved key
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <Row
                    hint="Optional JSON object. Leave blank to keep the current headers. Useful for routers that require attribution or organization headers."
                    htmlFor="provider-headers"
                    label="Extra headers"
                  >
                    <Textarea
                      className="max-h-28 field-sizing-fixed overflow-y-auto font-mono text-[12px]"
                      id="provider-headers"
                      onChange={(event) =>
                        setDraft((current) =>
                          current ? { ...current, headersText: event.target.value } : current,
                        )
                      }
                      placeholder='{"X-Title": "Koda"}'
                      rows={2}
                      value={draft.headersText}
                    />
                  </Row>
                  <Row htmlFor="provider-default" label="Default model">
                    <Select
                      items={splitLines(draft.modelsText).map((id) => ({
                        label: modelDisplayName(id, settings?.modelNames ?? {}),
                        value: id,
                      }))}
                      onValueChange={(next) => {
                        const value = (next as { value?: string } | null)?.value;
                        if (!value) return;
                        setDraft((current) =>
                          current ? { ...current, defaultModel: value } : current,
                        );
                      }}
                      value={
                        splitLines(draft.modelsText)
                          .map((id) => ({ label: modelDisplayName(id, settings?.modelNames ?? {}), value: id }))
                          .find((item) => item.value === draft.defaultModel) ?? null
                      }
                    >
                      <SelectTrigger id="provider-default">
                        <SelectValue placeholder="Choose a model" />
                      </SelectTrigger>
                      <SelectPopup>
                        {splitLines(draft.modelsText).map((id) => (
                          <SelectItem key={id} value={{ label: modelDisplayName(id, settings?.modelNames ?? {}), value: id }}>
                            {modelDisplayName(id, settings?.modelNames ?? {})}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </Row>
                </Ledger>

                <div className="flex items-center gap-2">
                  <Button
                    disabled={testing}
                    onClick={() => void runTest()}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {testing ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      <RefreshCw aria-hidden="true" />
                    )}
                    Test &amp; fetch models
                  </Button>
                  {testResult ? (
                    <p className="min-w-0 flex-1 text-[10.5px] leading-relaxed text-muted-foreground">
                      {testResult}
                    </p>
                  ) : null}
                </div>

                <div>
                  <p className="mb-1.5 text-[13px] font-medium">Models</p>
                  <ModelChoiceList
                    choices={splitLines(draft.modelsText).map((id) => ({
                      id,
                      name: settings?.modelNames?.[id] ?? "",
                      selected: true,
                    }))}
                    names={settings?.modelNames ?? {}}
                    onChange={(choices) =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              modelsText: choices
                                .filter((choice) => choice.selected)
                                .map((choice) => choice.id)
                                .join("\n"),
                            }
                          : current,
                      )
                    }
                    onAddManual={(id) =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              modelsText: [...splitLines(current.modelsText), id].join("\n"),
                            }
                          : current,
                      )
                    }
                  />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Select the models to expose. Use Test &amp; fetch models to refresh.
                  </p>
                </div>

                {draftError ? (
                  <p className="rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[11.5px] text-destructive-foreground">
                    {draftError}
                  </p>
                ) : null}
              </DialogPanel>
              <DialogFooter>
                {draft.custom ? (
                  <Button
                    className="me-auto"
                    onClick={() => setConfirmDelete(true)}
                    type="button"
                    variant="destructive-outline"
                  >
                    <Trash2 aria-hidden="true" />
                    Remove
                  </Button>
                ) : null}
                <Button onClick={() => setDraft(null)} type="button" variant="ghost">
                  Cancel
                </Button>
                <Button loading={savingDraft} type="submit">
                  Save provider
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogPopup>
      </Dialog>

      <AlertDialog onOpenChange={setConfirmDelete} open={confirmDelete}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {draft?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The provider and its saved key will be deleted. Chats are not
              affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogClose>
            <Button
              loading={savingDraft}
              onClick={() => void removeDraftProvider()}
              variant="destructive"
            >
              Remove provider
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Add custom provider */}
      <Dialog
        onOpenChange={(open) => {
          setCustomOpen(open);
          if (!open) {
            setCustom(emptyCustomProvider());
            setCustomError("");
            setDiscoverError("");
            lastProbe.current = "";
          }
        }}
        open={customOpen}
      >
        <DialogPopup>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              void addCustom();
            }}
          >
            <DialogHeader>
              <DialogTitle>Add a custom provider</DialogTitle>
              <DialogDescription>
                OpenAI-compatible or Anthropic Messages endpoint. Models are fetched
                automatically; pick the ones to expose and give Koda a friendly name.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto">
              <Field>
                <FieldLabel htmlFor="custom-name">Name</FieldLabel>
                <Input
                  id="custom-name"
                  onChange={(event) =>
                    setCustom((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="My router"
                  value={custom.name}
                />
              </Field>
              <Field>
                <FieldLabel>Protocol</FieldLabel>
                <Select
                  items={[
                    { label: "OpenAI-compatible", value: "openai" },
                    { label: "Anthropic Messages", value: "anthropic" },
                  ]}
                  onValueChange={(next) => {
                    const value = (next as { value?: ProviderKind } | null)?.value;
                    if (value) setCustom((current) => ({ ...current, kind: value }));
                  }}
                  value={
                    custom.kind === "anthropic"
                      ? { label: "Anthropic Messages", value: "anthropic" }
                      : { label: "OpenAI-compatible", value: "openai" }
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value={{ label: "OpenAI-compatible", value: "openai" }}>
                      OpenAI-compatible
                    </SelectItem>
                    <SelectItem value={{ label: "Anthropic Messages", value: "anthropic" }}>
                      Anthropic Messages
                    </SelectItem>
                  </SelectPopup>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="custom-base">Base URL</FieldLabel>
                <Input
                  id="custom-base"
                  onChange={(event) =>
                    setCustom((current) => ({ ...current, baseUrl: event.target.value }))
                  }
                  placeholder="https://api.example.com/v1"
                  value={custom.baseUrl}
                />
              </Field>
              <SecureInput
                onChange={(apiKey) => setCustom((current) => ({ ...current, apiKey }))}
                placeholder="sk-…"
                value={custom.apiKey}
              />
              <Field>
                <FieldLabel>Models</FieldLabel>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    disabled={!custom.baseUrl.trim() || discovering}
                    loading={discovering}
                    onClick={() => void probeModels(true)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" />
                    Refresh models
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Fetched automatically from the endpoint.
                  </span>
                </div>
                {discoverError ? (
                  <p className="rounded-lg border border-warning/24 bg-warning/8 px-3 py-2 text-[11.5px] text-warning-foreground">
                    {discoverError}
                  </p>
                ) : null}
                <ModelChoiceList
                  choices={custom.models}
                  names={settings?.modelNames ?? {}}
                  onChange={(models) => setCustom((current) => ({ ...current, models }))}
                  onAddManual={(id) =>
                    setCustom((current) => ({
                      ...current,
                      models: [
                        ...current.models.filter((model) => model.id !== id),
                        { id, name: "", selected: true },
                      ],
                      defaultModel: current.defaultModel || id,
                    }))
                  }
                />
              </Field>
              <Field>
                <FieldLabel>Default model</FieldLabel>
                <Select
                  items={custom.models
                    .filter((model) => model.selected)
                    .map((model) => ({
                      label: modelDisplayName(model.id, {
                        ...(settings?.modelNames ?? {}),
                        ...(model.name ? { [model.id]: model.name } : {}),
                      }),
                      value: model.id,
                    }))}
                  onValueChange={(next) => {
                    const value = (next as { value?: string } | null)?.value;
                    if (value) setCustom((current) => ({ ...current, defaultModel: value }));
                  }}
                  value={
                    custom.models
                      .filter((model) => model.selected)
                      .map((model) => ({
                        label: modelDisplayName(model.id, {
                          ...(settings?.modelNames ?? {}),
                          ...(model.name ? { [model.id]: model.name } : {}),
                        }),
                        value: model.id,
                      }))
                      .find((item) => item.value === custom.defaultModel) ?? null
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a model" />
                  </SelectTrigger>
                  <SelectPopup>
                    {custom.models
                      .filter((model) => model.selected)
                      .map((model) => (
                        <SelectItem
                          key={model.id}
                          value={{
                            label: modelDisplayName(model.id, {
                              ...(settings?.modelNames ?? {}),
                              ...(model.name ? { [model.id]: model.name } : {}),
                            }),
                            value: model.id,
                          }}
                        >
                          {modelDisplayName(model.id, {
                            ...(settings?.modelNames ?? {}),
                            ...(model.name ? { [model.id]: model.name } : {}),
                          })}
                        </SelectItem>
                      ))}
                  </SelectPopup>
                </Select>
              </Field>
              {customError ? (
                <p className="rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[11.5px] text-destructive-foreground">
                  {customError}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button onClick={() => setCustomOpen(false)} type="button" variant="ghost">
                Cancel
              </Button>
              <Button
                disabled={
                  !custom.name.trim() ||
                  !custom.baseUrl.trim() ||
                  !custom.models.some((model) => model.selected)
                }
                loading={customBusy}
                type="submit"
              >
                <Plus aria-hidden="true" />
                Add provider
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
