import type { ResolvedProvider } from "@/lib/ai/providers";
import { getResolvedProviders } from "@/lib/ai/settings";
import type { AuxiliaryModelRef } from "@/lib/ai/types";

export type AuxiliarySelection = {
  provider: ResolvedProvider;
  model: string;
};

/**
 * Resolve a workspace-configured helper model. A missing or half-configured
 * reference resolves to null so callers can fall back to their normal path.
 */
export async function resolveAuxiliary(
  ref: AuxiliaryModelRef | undefined,
): Promise<AuxiliarySelection | null> {
  if (!ref?.providerId || !ref.model) return null;
  const providers = await getResolvedProviders();
  const provider = providers.find(
    (item) =>
      item.definition.id === ref.providerId &&
      item.settings.enabled !== false &&
      (item.definition.keyless || Boolean(item.apiKey)),
  );
  if (!provider) return null;
  return { provider, model: ref.model };
}
