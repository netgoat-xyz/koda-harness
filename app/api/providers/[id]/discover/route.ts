import {
  discoverModelInfo,
  pickPreferredModel,
  toProviderView,
} from "@/lib/ai/providers";
import {
  getResolvedProvider,
  saveProviderPatch,
} from "@/lib/ai/settings";


export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const data = await getResolvedProvider(id);
  if (!data) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    baseUrl?: string;
    apiKey?: string;
    persist?: boolean;
  };
  const { models, names } = await discoverModelInfo(data.provider, {
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    timeoutMs: 8000,
  });
  if (!models.length) {
    return Response.json(
      {
        error:
          "No models were returned. Check that the endpoint is running, the base URL is right, and the API key is valid.",
        models: [],
        names: {},
      },
      { status: 502 },
    );
  }
  if (body.persist !== false) {
    const currentDefault = data.provider.settings.defaultModel;
    await saveProviderPatch(id, {
      models,
      defaultModel: pickPreferredModel(models, currentDefault),
    });
  }
  const updated = await getResolvedProvider(id);
  return Response.json({
    models,
    names,
    provider: updated ? toProviderView(updated.provider, true) : null,
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const data = await getResolvedProvider(id);
  if (!data) {
    return Response.json({ error: "Provider not found" }, { status: 404 });
  }
  const { models, names } = await discoverModelInfo(data.provider, {
    timeoutMs: data.provider.definition.local ? 3000 : 8000,
  });
  return Response.json({ models, names });
}
