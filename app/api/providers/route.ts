import {
  allProviderDefinitions,
  discoverModels,
  pickPreferredModel,
  resolveProvider,
  toProviderView,
} from "@/lib/ai/providers";
import {
  addCustomProvider,
  getSettingsFile,
} from "@/lib/ai/settings";
import type { ProviderView } from "@/lib/ai/types";


async function withLocalDiscovery(
  provider: ReturnType<typeof resolveProvider>,
): Promise<ProviderView> {
  if (!provider.definition.local) {
    return toProviderView(provider);
  }
  const models = await discoverModels(provider, { timeoutMs: 2200 });
  const merged = models.length
    ? {
        ...provider,
        models,
        defaultModel: pickPreferredModel(models, provider.settings.defaultModel),
      }
    : provider;
  return toProviderView(merged, models.length > 0);
}

export async function GET() {
  const file = await getSettingsFile();
  const definitions = allProviderDefinitions(file.customProviders);
  const resolved = definitions.map((definition) =>
    resolveProvider(definition, file.providers[definition.id]),
  );
  const providers = await Promise.all(resolved.map(withLocalDiscovery));
  return Response.json(
    { providers, app: file.app },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    kind?: string;
    baseUrl?: string;
    models?: string[];
    defaultModel?: string;
    description?: string;
    apiKey?: string;
  };
  try {
    const { id } = await addCustomProvider(body);
    return Response.json({ id }, { status: 201 });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "Could not add provider",
      },
      { status: 400 },
    );
  }
}
