import type { AppSettings, ReasoningEffort } from "@/lib/ai/types";
import {
  getSettingsFile,
  normalizeAuxModelRef,
  saveAppSettings,
} from "@/lib/ai/settings";
import { EFFORTS } from "@/lib/ai/providers";


export async function GET() {
  const file = await getSettingsFile();
  return Response.json(
    { settings: file.app },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Partial<AppSettings>;
  const patch: Partial<AppSettings> = {};

  if (typeof body.defaultProviderId === "string") {
    patch.defaultProviderId = body.defaultProviderId.trim();
  }
  if (typeof body.defaultModel === "string") {
    patch.defaultModel = body.defaultModel.trim();
  }
  if (
    typeof body.defaultEffort === "string" &&
    EFFORTS.includes(body.defaultEffort as ReasoningEffort)
  ) {
    patch.defaultEffort = body.defaultEffort as ReasoningEffort;
  }
  if (body.toolPermissions && typeof body.toolPermissions === "object") {
    patch.toolPermissions = Object.fromEntries(
      Object.entries(body.toolPermissions)
        .filter(([, value]) => typeof value === "boolean")
        .map(([key, value]) => [key, Boolean(value)]),
    );
  }
  if (Array.isArray(body.disabledSkills)) {
    patch.disabledSkills = [
      ...new Set(
        body.disabledSkills
          .map((id) => String(id).trim())
          .filter((id) => id.length > 0 && id.length <= 120),
      ),
    ].slice(0, 200);
  }
  if (typeof body.systemPrompt === "string") {
    patch.systemPrompt = body.systemPrompt.slice(0, 4000);
  }
  if (typeof body.temperature === "number" && Number.isFinite(body.temperature)) {
    patch.temperature = Math.min(2, Math.max(0, body.temperature));
  }
  if (body.webSearch && typeof body.webSearch === "object") {
    const provider = body.webSearch.provider;
    if (provider === "auto" || provider === "exa" || provider === "duckduckgo") {
      patch.webSearch = { provider };
    }
  }
  if (body.modelNames && typeof body.modelNames === "object") {
    patch.modelNames = Object.fromEntries(
      Object.entries(body.modelNames)
        .filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" &&
            Boolean(entry[1].trim()) &&
            entry[0].length <= 200,
        )
        .map(([id, name]) => [id, name.trim().slice(0, 80)]),
    );
  }
  if (body.contextLimits && typeof body.contextLimits === "object") {
    patch.contextLimits = Object.fromEntries(
      Object.entries(body.contextLimits)
        .filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === "number" &&
            Number.isFinite(entry[1]) &&
            entry[1] >= 2_000 &&
            entry[1] <= 10_000_000 &&
            entry[0].length <= 200,
        )
        .map(([id, value]) => [id, Math.floor(value)]),
    );
  }
  if (body.runtime && typeof body.runtime === "object") {
    const text = (value: unknown, max: number) =>
      typeof value === "string" ? value.trim().slice(0, max) : "";
    patch.runtime = {
      timezone: text(body.runtime.timezone, 80),
      locale: text(body.runtime.locale, 40),
      location: text(body.runtime.location, 120),
    };
  }
  if (body.embeddingModel && typeof body.embeddingModel === "object") {
    patch.embeddingModel = normalizeAuxModelRef(body.embeddingModel);
  }
  if (body.describeModel && typeof body.describeModel === "object") {
    patch.describeModel = normalizeAuxModelRef(body.describeModel);
  }

  await saveAppSettings(patch);
  const file = await getSettingsFile();
  return Response.json({ settings: file.app });
}
