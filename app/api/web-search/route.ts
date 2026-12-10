import { getSettingsFile } from "@/lib/ai/settings";
import { searchWeb } from "@/lib/ai/web-search";

export async function GET() {
  const file = await getSettingsFile();
  return Response.json(
    {
      exaConfigured: Boolean(process.env.EXA_API_KEY?.trim()),
      provider: file.app.webSearch.provider,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { query?: string };
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query) {
    return Response.json({ error: "Query is required" }, { status: 400 });
  }
  try {
    const result = await searchWeb({ query, limit: 3 });
    return Response.json({
      engine: result.engine,
      fallbackReason: result.fallbackReason,
      results: result.results,
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "Web search is unavailable.",
      },
      { status: 502 },
    );
  }
}
