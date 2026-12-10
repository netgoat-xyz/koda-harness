import {
  createSkill,
  listSkillsForClient,
} from "@/lib/skills";

const MAX_BODY = 80_000;

export async function GET(request: Request) {
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  const payload = await listSkillsForClient({ fresh });
  return Response.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw.length > MAX_BODY) {
    return Response.json({ error: "Skill is too large" }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const skill = await createSkill(body);
    return Response.json({ skill });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "The skill could not be saved.",
      },
      { status: 400 },
    );
  }
}
