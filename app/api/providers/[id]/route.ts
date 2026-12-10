import {
  discoverModels,
  findDefinition,
  pickPreferredModel,
  toProviderView,
} from "@/lib/ai/providers";
import {
  getResolvedProvider,
  getSettingsFile,
  removeCustomProvider,
  saveProviderPatch,
  type ProviderPatch,
} from "@/lib/ai/settings";


export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const data = await getResolvedProvider(id);
  if (!data) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  const models = data.provider.definition.local
    ? await discoverModels(data.provider, { timeoutMs: 2200 })
    : [];
  const merged = models.length
    ? {
        ...data.provider,
        models,
        defaultModel: pickPreferredModel(
          models,
          data.provider.settings.defaultModel,
        ),
      }
    : data.provider;
  return Response.json(
    { provider: toProviderView(merged, models.length > 0) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const file = await getSettingsFile();
  const definition = findDefinition(id, file.customProviders);
  if (!definition) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as ProviderPatch;
  try {
    await saveProviderPatch(id, body);
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not save provider" },
      { status: 400 },
    );
  }
  const data = await getResolvedProvider(id);
  if (!data) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  return Response.json({ provider: toProviderView(data.provider) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const file = await getSettingsFile();
  const definition = findDefinition(id, file.customProviders);
  if (!definition) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  if (!definition.custom) {
    return Response.json(
      { error: "Built-in providers cannot be removed" },
      { status: 400 },
    );
  }
  await removeCustomProvider(id);
  return Response.json({ ok: true });
}
