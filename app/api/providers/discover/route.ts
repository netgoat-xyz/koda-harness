import {
  customToDefinition,
  discoverModelInfo,
  resolveProvider,
} from "@/lib/ai/providers";
import type { ProviderKind } from "@/lib/ai/types";

/**
 * Probe an endpoint before it is saved, so the add-provider dialog can show
 * real models and their display names. No configuration is persisted here.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    kind?: string;
    baseUrl?: string;
    apiKey?: string;
    headers?: Record<string, string>;
  };
  const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  if (!/^https?:\/\/\S+/i.test(baseUrl)) {
    return Response.json(
      { error: "Enter a valid http(s) base URL first." },
      { status: 400 },
    );
  }
  const kind: ProviderKind = body.kind === "anthropic" ? "anthropic" : "openai";
  const definition = customToDefinition({
    id: "endpoint-probe",
    name: "Endpoint probe",
    kind,
    baseUrl,
    models: [],
    defaultModel: "",
    description: "",
  });
  const provider = resolveProvider(definition, {
    baseUrl,
    ...(typeof body.apiKey === "string" && body.apiKey.trim()
      ? { apiKey: body.apiKey.trim() }
      : {}),
    ...(body.headers && typeof body.headers === "object"
      ? { headers: body.headers }
      : {}),
  });
  const discovery = await discoverModelInfo(provider, { timeoutMs: 9000 });
  if (!discovery.models.length) {
    return Response.json(
      {
        error:
          "No models were returned. Check the base URL and API key, or add model ids manually.",
        ...discovery,
      },
      { status: 502 },
    );
  }
  return Response.json(discovery);
}
