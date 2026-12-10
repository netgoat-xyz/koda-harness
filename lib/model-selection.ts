import type {
  AppSettings,
  ProviderView,
  ReasoningEffort,
} from "@/lib/ai/types";

export type ModelSelection = {
  providerId: string;
  model: string;
  effort: ReasoningEffort;
  /** Tools are always active; kept so older stored selections still parse. */
  toolsEnabled: boolean;
  /** Snapshot of the workspace default when this effort was chosen. */
  effortDefault?: ReasoningEffort;
};

const KEY = "koda.model-selection";
let currentDefaultEffort: ReasoningEffort = "medium";

export function readStoredSelection(): Partial<ModelSelection> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ModelSelection>;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function storeSelection(
  selection: ModelSelection,
  defaultEffort: ReasoningEffort = currentDefaultEffort,
) {
  currentDefaultEffort = defaultEffort;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...selection, effortDefault: defaultEffort }),
    );
  } catch {
    // Storage can be blocked; selection still works for this session.
  }
}

/**
 * True when a stored per-chat effort is still meaningful. When the workspace
 * default changes we discard stored efforts so the Settings control wins.
 */
export function storedEffortIsCurrent(settings: AppSettings) {
  return readStoredSelection()?.effortDefault === settings.defaultEffort;
}

export function selectionFrom(providers: ProviderView[], settings: AppSettings): ModelSelection {
  const usable = providers.filter(
    (provider) =>
      provider.enabled &&
      (provider.configured || provider.available) &&
      (provider.models.length > 0 || provider.defaultModel),
  );
  currentDefaultEffort = settings.defaultEffort;
  const stored = readStoredSelection();
  const effortIsCurrent = stored?.effortDefault === settings.defaultEffort;
  const storedProvider = stored?.providerId
    ? usable.find((provider) => provider.id === stored.providerId)
    : undefined;
  if (storedProvider) {
    const model =
      stored?.model && storedProvider.models.includes(stored.model)
        ? stored.model
        : storedProvider.defaultModel || storedProvider.models[0] || "";
    return {
      providerId: storedProvider.id,
      model,
      effort:
        effortIsCurrent && stored?.effort ? stored.effort : settings.defaultEffort,
      effortDefault: settings.defaultEffort,
      toolsEnabled: true,
    };
  }

  const preferred = settings.defaultProviderId
    ? usable.find((provider) => provider.id === settings.defaultProviderId)
    : undefined;
  const local = usable.find((provider) => provider.local && provider.available);
  const provider = preferred ?? local ?? usable[0];
  if (provider) {
    const model =
      settings.defaultProviderId === provider.id && settings.defaultModel
        ? settings.defaultModel
        : provider.defaultModel || provider.models[0] || "";
    return {
      providerId: provider.id,
      model: provider.models.includes(model)
        ? model
        : provider.defaultModel || provider.models[0] || model,
      effort: settings.defaultEffort,
      effortDefault: settings.defaultEffort,
      toolsEnabled: true,
    };
  }
  return {
    providerId: "",
    model: "",
    effort: settings.defaultEffort,
    effortDefault: settings.defaultEffort,
    toolsEnabled: true,
  };
}
