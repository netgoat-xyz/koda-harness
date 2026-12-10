import type {
  AppSettings,
  ProviderCustomDefinition,
  ProviderDefinition,
  ProviderKind,
  ProviderSettings,
  ProviderView,
  ReasoningEffort,
} from "@/lib/ai/types";

export const EFFORTS: ReasoningEffort[] = ["off", "low", "medium", "high", "max"];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  defaultEffort: "medium",
  toolsEnabled: true,
  toolPermissions: {
    get_current_time: true,
    calculate: true,
    search_memories: true,
    save_memory: true,
    fetch_url: true,
    web_search: true,
    render_ui: true,
    use_skill: true,
    propose_file_change: true,
    run_code: true,
    push_artifact: true,
    consult_chief: true,
    message_agent: true,
    manage_schedules: true,
    create_agent: true,
    mcp: true,
    close_chat: true,
  },
  disabledSkills: [],
  systemPrompt: "",
  temperature: 0.7,
  webSearch: { provider: "auto" },
  runtime: { timezone: "", locale: "", location: "" },
  modelNames: {},
  contextLimits: {},
  embeddingModel: { providerId: "", model: "" },
  describeModel: { providerId: "", model: "" },
};

export const BUILTIN_PROVIDERS: ProviderDefinition[] = [
  {
    id: "ollama",
    name: "Ollama",
    kind: "openai",
    description:
      "Run open models locally with Ollama. Uses its OpenAI-compatible endpoint.",
    baseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "llama3.2",
    models: ["llama3.2", "qwen3", "gpt-oss:20b", "llama3.1"],
    local: true,
    keyless: true,
    envKeys: ["OLLAMA_API_KEY"],
    docsUrl: "https://ollama.com",
  },
  {
    id: "llamacpp",
    name: "llama.cpp",
    kind: "openai",
    description:
      "Talk to a local llama-server. Start it with the OpenAI-compatible /v1 API.",
    baseUrl: "http://127.0.0.1:8080/v1",
    defaultModel: "local-model",
    models: ["local-model"],
    local: true,
    keyless: true,
    envKeys: ["LLAMACPP_API_KEY"],
    docsUrl: "https://github.com/ggml-org/llama.cpp",
  },
  {
    id: "groq",
    name: "Groq",
    kind: "openai",
    description: "Very fast inference for open models, OpenAI-compatible.",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    models: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "openai/gpt-oss-120b",
      "qwen/qwen3-32b",
    ],
    local: false,
    keyless: false,
    envKeys: ["GROQ_API_KEY"],
    docsUrl: "https://console.groq.com",
  },
  {
    id: "openai",
    name: "OpenAI / ChatGPT",
    kind: "openai",
    description: "GPT models through the OpenAI API and any ChatGPT-compatible key.",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o", "o4-mini", "gpt-5", "gpt-5-mini"],
    local: false,
    keyless: false,
    envKeys: ["OPENAI_API_KEY"],
    docsUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    kind: "anthropic",
    description:
      "Claude models with native extended thinking, streaming, and tool use.",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-5",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
    local: false,
    keyless: false,
    envKeys: ["ANTHROPIC_API_KEY"],
    docsUrl: "https://console.anthropic.com",
  },
  {
    id: "xai",
    name: "xAI Grok",
    kind: "openai",
    description: "Grok models from xAI, served through an OpenAI-compatible API.",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4",
    models: ["grok-4", "grok-3", "grok-3-mini"],
    local: false,
    keyless: false,
    envKeys: ["XAI_API_KEY"],
    docsUrl: "https://console.x.ai",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    kind: "openai",
    description:
      "Wafer-scale inference with an OpenAI-compatible endpoint and streaming tool calls.",
    baseUrl: "https://api.cerebras.ai/v1",
    defaultModel: "gpt-oss-120b",
    models: [
      "gpt-oss-120b",
      "llama-3.3-70b",
      "llama3.1-8b",
      "qwen-3-32b",
      "llama-4-scout-17b-16e-instruct",
    ],
    local: false,
    keyless: false,
    envKeys: ["CEREBRAS_API_KEY"],
    docsUrl: "https://cloud.cerebras.ai",
  },
];

export const PROVIDER_KIND_LABEL: Record<ProviderKind, string> = {
  openai: "OpenAI-compatible",
  anthropic: "Anthropic Messages",
};

export type ProviderSettingsFile = {
  providers: Record<string, ProviderSettings>;
  customProviders: ProviderCustomDefinition[];
  app: AppSettings;
};

export type ResolvedProvider = {
  definition: ProviderDefinition;
  settings: ProviderSettings;
  baseUrl: string;
  apiKey: string;
  keySource: ProviderView["keySource"];
  models: string[];
  defaultModel: string;
  headers: Record<string, string>;
};

export function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, "");
}

export function customToDefinition(
  custom: ProviderCustomDefinition,
): ProviderDefinition {
  return {
    id: custom.id,
    name: custom.name,
    kind: custom.kind,
    description: custom.description || "A custom OpenAI-compatible endpoint.",
    baseUrl: normalizeBaseUrl(custom.baseUrl),
    defaultModel: custom.defaultModel || custom.models[0] || "default",
    models: custom.models,
    local: false,
    keyless: false,
    envKeys: [],
    custom: true,
  };
}

export function allProviderDefinitions(
  customProviders: ProviderCustomDefinition[],
) {
  return [
    ...BUILTIN_PROVIDERS,
    ...customProviders.map(customToDefinition),
  ];
}

export function findDefinition(
  id: string,
  customProviders: ProviderCustomDefinition[],
) {
  return allProviderDefinitions(customProviders).find((item) => item.id === id);
}

function envValue(keys: string[]) {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (value) return value;
  }
  return "";
}

export function resolveProvider(
  definition: ProviderDefinition,
  settings: ProviderSettings | undefined,
): ResolvedProvider {
  const baseUrl = normalizeBaseUrl(settings?.baseUrl || definition.baseUrl);
  const settingsKey = settings?.apiKey?.trim() ?? "";
  const environmentKey = envValue(definition.envKeys);
  const apiKey = settingsKey || environmentKey;
  const keySource: ProviderView["keySource"] = settingsKey
    ? "settings"
    : environmentKey
      ? "environment"
      : definition.keyless
        ? "not-needed"
        : "none";
  const models = settings?.models?.length
    ? settings.models
    : definition.models;
  return {
    definition,
    settings: settings ?? {},
    baseUrl,
    apiKey,
    keySource,
    models: [...new Set(models.filter(Boolean))],
    defaultModel:
      settings?.defaultModel || models[0] || definition.defaultModel,
    headers: settings?.headers ?? {},
  };
}

function modelScore(id: string) {
  const value = id.toLowerCase();
  let score = 0;
  if (/frontier/.test(value)) score += 36;
  else if (/koda/.test(value)) score += 30;
  if (/instruct|chat/.test(value)) score += 8;
  if (/latest/.test(value)) score += 4;
  if (/embed|rerank|whisper|tts|vision|\bvl\b/.test(value)) score -= 20;
  if (/tiny|nano|350m|0\.5b|1\.7b|2b/.test(value)) score -= 10;
  return score;
}

export function pickPreferredModel(models: string[], fallback?: string) {
  if (!models.length) return fallback ?? "";
  if (fallback && models.includes(fallback)) return fallback;
  return [...models].sort(
    (a, b) => modelScore(b) - modelScore(a) || a.localeCompare(b),
  )[0];
}

export function providerKeyHint(apiKey: string) {
  if (!apiKey) return undefined;
  if (apiKey.length <= 4) return `••••${apiKey}`;
  return `••••${apiKey.slice(-4)}`;
}

export function toProviderView(
  resolved: ResolvedProvider,
  available?: boolean,
): ProviderView {
  const { definition, settings, baseUrl, apiKey, keySource, models } = resolved;
  const enabled = settings.enabled ?? true;
  const hasApiKey = apiKey.length > 0;
  const configured =
    enabled &&
    (definition.keyless
      ? available !== false
      : keySource === "environment" || hasApiKey);
  return {
    ...definition,
    baseUrl,
    models,
    defaultModel: resolved.defaultModel,
    enabled,
    configured,
    hasApiKey,
    keyHint: providerKeyHint(apiKey),
    keySource,
    available,
    custom: Boolean(definition.custom),
    settings: {
      baseUrl,
      apiKeySet: hasApiKey,
      models,
      defaultModel: resolved.defaultModel,
      enabled,
    },
  };
}

/** OpenAI-style auth and extra headers shared by discovery and generation. */
export function providerHeaders(
  provider: ResolvedProvider,
  stream = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: stream ? "text/event-stream" : "application/json",
  };
  if (provider.definition.kind === "anthropic") {
    if (provider.apiKey) headers["x-api-key"] = provider.apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (provider.apiKey) {
    headers.Authorization = `Bearer ${provider.apiKey}`;
  }
  return { ...provider.headers, ...headers };
}

export type DiscoverOptions = {
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
};

export type ModelDiscovery = {
  models: string[];
  /** Provider-supplied display names, keyed by model id. */
  names: Record<string, string>;
};

/**
 * Best-effort model discovery. Returns empty results instead of throwing so
 * UI probes stay cheap. Display names are kept separate from ids: ids are the
 * values sent to the provider, names are only for humans.
 */
export async function discoverModelInfo(
  provider: ResolvedProvider,
  options: DiscoverOptions = {},
): Promise<ModelDiscovery> {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl || provider.baseUrl,
  );
  const apiKey = options.apiKey?.trim()
    ? options.apiKey.trim()
    : provider.apiKey;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (provider.definition.kind === "anthropic") {
    if (apiKey) headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  Object.assign(headers, provider.headers);

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? (provider.definition.local ? 2500 : 7000),
  );
  try {
    const response = await fetch(`${baseUrl}/models`, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return { models: [], names: {} };
    const body = (await response.json()) as {
      data?: Array<{ id?: string; name?: string; model?: string }>;
      models?: Array<{ id?: string; name?: string; model?: string }>;
    };
    const list = (body.data ?? body.models ?? []) as Array<
      Record<string, unknown>
    >;
    const entries = list
      .map((item) => {
        const id = String(item.id ?? item.model ?? item.name ?? "").trim();
        const name = typeof item.name === "string" ? item.name.trim() : "";
        return { id, name: name && name !== id ? name : "" };
      })
      .filter((entry) => entry.id);
    const names: Record<string, string> = {};
    for (const entry of entries) {
      if (entry.name && !names[entry.id]) names[entry.id] = entry.name;
    }
    return {
      models: [...new Set(entries.map((entry) => entry.id))].sort((a, b) =>
        a.localeCompare(b),
      ),
      names,
    };
  } catch {
    return { models: [], names: {} };
  } finally {
    clearTimeout(timeout);
  }
}

/** Backwards-compatible helper for callers that only need model ids. */
export async function discoverModels(
  provider: ResolvedProvider,
  options: DiscoverOptions = {},
): Promise<string[]> {
  return (await discoverModelInfo(provider, options)).models;
}
