import { installMarketplaceItem } from "@/lib/marketplace/server";

const MAX_BODY = 30_000;

export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_BODY) {
    return Response.json({ error: "That install request is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const type = body.type === "agent" ? "agent" : "mcp";
  const path = typeof body.path === "string" ? body.path.trim() : "";
  if (!path) {
    return Response.json({ error: "A manifest path is required." }, { status: 400 });
  }

  const setup: Record<string, string> = {};
  if (body.setup && typeof body.setup === "object" && !Array.isArray(body.setup)) {
    for (const [key, value] of Object.entries(
      body.setup as Record<string, unknown>,
    ).slice(0, 12)) {
      if (typeof value !== "string") continue;
      setup[key.slice(0, 80)] = value.slice(0, 2000);
    }
  }

  try {
    const result = await installMarketplaceItem({ type, path, setup });
    return Response.json(result, { status: 201 });
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "The item could not be installed.";
    const status = message.toLowerCase().includes("already") ? 409 : 400;
    return Response.json({ error: message }, { status });
  }
}
