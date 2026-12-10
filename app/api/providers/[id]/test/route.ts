import { discoverModelInfo, toProviderView } from "@/lib/ai/providers";
import { getResolvedProvider } from "@/lib/ai/settings";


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
    model?: string;
  };
  const started = Date.now();
  const { models, names } = await discoverModelInfo(data.provider, {
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    timeoutMs: 8000,
  });
  if (models.length) {
    return Response.json({
      ok: true,
      latencyMs: Date.now() - started,
      models,
      names,
      provider: toProviderView({ ...data.provider, models }, true),
    });
  }

  // Some proxies do not expose /models. Fall back to a tiny completion.
  const baseUrl = (body.baseUrl || data.provider.baseUrl).replace(/\/+$/, "");
  const apiKey = body.apiKey?.trim() || data.provider.apiKey;
  const model = body.model || data.provider.defaultModel;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (data.provider.definition.kind === "anthropic") {
    if (apiKey) headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  Object.assign(headers, data.provider.headers);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(
      data.provider.definition.kind === "anthropic"
        ? `${baseUrl}/messages`
        : `${baseUrl}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(
          data.provider.definition.kind === "anthropic"
            ? {
                model,
                max_tokens: 1,
                messages: [{ role: "user", content: "hi" }],
              }
            : {
                model,
                max_tokens: 1,
                messages: [{ role: "user", content: "hi" }],
              },
        ),
        signal: controller.signal,
        cache: "no-store",
      },
    );
    const text = await response.text();
    if (!response.ok) {
      return Response.json(
        {
          ok: false,
          latencyMs: Date.now() - started,
          error: `Provider responded with ${response.status}: ${text.slice(0, 300)}`,
        },
        { status: 502 },
      );
    }
    return Response.json({
      ok: true,
      latencyMs: Date.now() - started,
      models: [model],
      provider: toProviderView(
        { ...data.provider, models: [model], defaultModel: model },
        true,
      ),
    });
  } catch (cause) {
    return Response.json(
      {
        ok: false,
        latencyMs: Date.now() - started,
        error:
          cause instanceof Error
            ? `Could not reach ${baseUrl}. Is the server running and the URL correct? (${cause.message})`
            : "Could not reach the provider.",
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
}
