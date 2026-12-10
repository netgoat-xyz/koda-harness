import type {
  AppSettings,
  AuxiliaryModelRef,
  ProviderCustomDefinition,
  ProviderSettings,
} from "@/lib/ai/types";
import {
  allProviderDefinitions,
  BUILTIN_PROVIDERS,
  customToDefinition,
  DEFAULT_APP_SETTINGS,
  findDefinition,
  normalizeBaseUrl,
  resolveProvider,
  type ProviderSettingsFile,
  type ResolvedProvider,
} from "@/lib/ai/providers";
import { getDb } from "@/lib/db";

type SettingsDoc = {
  _id: string;
  app?: Partial<AppSettings>;
  providers?: Record<string, ProviderSettings>;
  customProviders?: ProviderCustomDefinition[];
  updatedAt?: Date;
};

const SETTINGS_ID = "app";

export function normalizeAuxModelRef(
  value: Partial<AuxiliaryModelRef> | undefined,
): AuxiliaryModelRef {
  const text = (input: unknown, max: number) =>
    typeof input === "string" ? input.trim().slice(0, max) : "";
  return {
    providerId: text(value?.providerId, 120),
    model: text(value?.model, 240),
  };
}

function mergeAppSettings(value: Partial<AppSettings> | undefined): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    ...value,
    // Tools are always active; older stored settings may still carry false.
    toolsEnabled: true,
    defaultEffort: value?.defaultEffort ?? DEFAULT_APP_SETTINGS.defaultEffort,
    toolPermissions: {
      ...DEFAULT_APP_SETTINGS.toolPermissions,
      ...(value?.toolPermissions ?? {}),
    },
    disabledSkills: Array.isArray(value?.disabledSkills)
      ? value.disabledSkills.filter((id) => typeof id === "string").slice(0, 200)
      : [],
    systemPrompt: value?.systemPrompt ?? DEFAULT_APP_SETTINGS.systemPrompt,
    temperature:
      typeof value?.temperature === "number"
        ? value.temperature
        : DEFAULT_APP_SETTINGS.temperature,
    webSearch: {
      provider:
        value?.webSearch?.provider === "exa" ||
        value?.webSearch?.provider === "duckduckgo"
          ? value.webSearch.provider
          : "auto",
    },
    runtime: {
      timezone: value?.runtime?.timezone ?? "",
      locale: value?.runtime?.locale ?? "",
      location: value?.runtime?.location ?? "",
    },
    modelNames:
      value?.modelNames && typeof value.modelNames === "object"
        ? Object.fromEntries(
            Object.entries(value.modelNames).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string" && Boolean(entry[1].trim()),
            ),
          )
        : {},
    contextLimits:
      value?.contextLimits && typeof value.contextLimits === "object"
        ? Object.fromEntries(
            Object.entries(value.contextLimits).filter(
              (entry): entry is [string, number] =>
                typeof entry[1] === "number" &&
                Number.isFinite(entry[1]) &&
                entry[1] > 0,
            ),
          )
        : {},
    embeddingModel: normalizeAuxModelRef(value?.embeddingModel),
    describeModel: normalizeAuxModelRef(value?.describeModel),
  };
}

async function readDoc(): Promise<SettingsDoc> {
  const db = await getDb();
  const doc = await db
    .collection<SettingsDoc>("settings")
    .findOne({ _id: SETTINGS_ID });
  return doc ?? { _id: SETTINGS_ID };
}

export async function getSettingsFile(): Promise<ProviderSettingsFile> {
  const doc = await readDoc();
  return {
    app: mergeAppSettings(doc.app),
    providers: doc.providers ?? {},
    customProviders: doc.customProviders ?? [],
  };
}

export async function updateSettingsFile(
  update: (current: SettingsDoc) => SettingsDoc,
): Promise<ProviderSettingsFile> {
  const db = await getDb();
  const current = await readDoc();
  const next = update(current);
  await db
    .collection<SettingsDoc>("settings")
    .updateOne(
      { _id: SETTINGS_ID },
      { $set: { ...next, _id: SETTINGS_ID, updatedAt: new Date() } },
      { upsert: true },
    );
  return getSettingsFile();
}

export async function getResolvedProviders(): Promise<ResolvedProvider[]> {
  const file = await getSettingsFile();
  return allProviderDefinitions(file.customProviders).map((definition) =>
    resolveProvider(definition, file.providers[definition.id]),
  );
}

export async function getResolvedProvider(id: string) {
  const file = await getSettingsFile();
  const definition = findDefinition(id, file.customProviders);
  if (!definition) return null;
  return {
    file,
    provider: resolveProvider(definition, file.providers[id]),
  };
}

export type ProviderPatch = Omit<Partial<ProviderSettings>, "apiKey"> & {
  apiKey?: string | null;
};

export function sanitizeProviderPatch(
  patch: ProviderPatch,
): Partial<ProviderSettings> {
  const next: Partial<ProviderSettings> = {};
  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (patch.apiKey === null) next.apiKey = "";
  else if (typeof patch.apiKey === "string" && patch.apiKey.trim()) {
    next.apiKey = patch.apiKey.trim();
  }
  if (typeof patch.baseUrl === "string" && patch.baseUrl.trim()) {
    const baseUrl = normalizeBaseUrl(patch.baseUrl);
    if (!/^https?:\/\//i.test(baseUrl)) {
      throw new Error("Base URL must start with http:// or https://");
    }
    next.baseUrl = baseUrl;
  }
  if (Array.isArray(patch.models)) {
    next.models = [
      ...new Set(
        patch.models
          .map((model) => String(model).trim())
          .filter((model) => model.length > 0),
      ),
    ];
  }
  if (typeof patch.defaultModel === "string") {
    next.defaultModel = patch.defaultModel.trim();
  }
  if (patch.headers && typeof patch.headers === "object") {
    next.headers = patch.headers;
  }
  return next;
}

export async function saveProviderPatch(
  id: string,
  patch: ProviderPatch,
) {
  const clean = sanitizeProviderPatch(patch);
  await updateSettingsFile((current) => ({
    ...current,
    providers: {
      ...(current.providers ?? {}),
      [id]: { ...(current.providers?.[id] ?? {}), ...clean },
    },
  }));
}

export function slugifyProviderId(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return `custom-${slug || "provider"}`;
}

export async function addCustomProvider(input: {
  name?: string;
  kind?: string;
  baseUrl?: string;
  models?: string[];
  defaultModel?: string;
  description?: string;
  apiKey?: string;
}): Promise<{ id: string }> {
  const name = input.name?.trim();
  const baseUrl = input.baseUrl ? normalizeBaseUrl(input.baseUrl) : "";
  if (!name) throw new Error("Provider name is required");
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error("Base URL must start with http:// or https://");
  }
  const kind = input.kind === "anthropic" ? "anthropic" : "openai";
  const models = [
    ...new Set(
      (input.models ?? [])
        .map((model) => String(model).trim())
        .filter(Boolean),
    ),
  ];
  const file = await getSettingsFile();
  let id = slugifyProviderId(name);
  let suffix = 2;
  while (
    [...BUILTIN_PROVIDERS, ...file.customProviders].some(
      (provider) => provider.id === id,
    )
  ) {
    id = `${slugifyProviderId(name)}-${suffix++}`;
  }
  const custom: ProviderCustomDefinition = {
    id,
    name,
    kind,
    baseUrl,
    models,
    defaultModel: input.defaultModel?.trim() || models[0] || "default",
    description:
      input.description?.trim() || "A custom OpenAI-compatible endpoint.",
  };
  await updateSettingsFile((current) => ({
    ...current,
    customProviders: [...(current.customProviders ?? []), custom],
    providers: {
      ...(current.providers ?? {}),
      [id]: input.apiKey?.trim()
        ? { apiKey: input.apiKey.trim(), models, defaultModel: custom.defaultModel }
        : { models, defaultModel: custom.defaultModel },
    },
  }));
  return { id };
}

export async function removeCustomProvider(id: string) {
  await updateSettingsFile((current) => {
    const providers = { ...(current.providers ?? {}) };
    delete providers[id];
    return {
      ...current,
      providers,
      customProviders: (current.customProviders ?? []).filter(
        (provider) => provider.id !== id,
      ),
      app:
        current.app?.defaultProviderId === id
          ? { ...current.app, defaultProviderId: "ollama", defaultModel: "" }
          : current.app,
    };
  });
}

export async function saveAppSettings(patch: Partial<AppSettings>) {
  await updateSettingsFile((current) => ({
    ...current,
    app: mergeAppSettings({ ...(current.app ?? {}), ...patch }),
  }));
}

export { customToDefinition, DEFAULT_APP_SETTINGS };
