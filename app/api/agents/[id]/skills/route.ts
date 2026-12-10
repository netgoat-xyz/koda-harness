import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc } from "@/lib/data";
import { listAppSkills, listAgentSkills } from "@/lib/skills/store";
import { createSkill, removeSkill, updateSkill } from "@/lib/skills";

/**
 * Per-agent skill management:
 * - GET:    attached (user-provided), authored (made by the agent while
 *           dreaming), and available global skills to attach.
 * - POST:   create an agent-scoped skill (written by the user for this agent).
 * - PATCH:  attach / detach global skills.
 */

async function findAgent(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  const agent = await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: objectId });
  return agent ?? null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  const attachedIds = new Set(agent.skillIds ?? []);
  const [all, authored] = await Promise.all([
    listAppSkills(),
    listAgentSkills(id),
  ]);
  const attached = all.filter((skill) => attachedIds.has(skill.id));
  const available = all.filter((skill) => !attachedIds.has(skill.id));
  return Response.json({ skills: { attached, authored, available } });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    description?: unknown;
    instructions?: unknown;
  };
  try {
    const skill = await createSkill(body, {
      scope: "agent",
      ownerId: id,
      author: "user",
    });
    return Response.json({ skill }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Invalid skill" },
      { status: 400 },
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    attach?: unknown;
    detach?: unknown;
  };
  const attach = Array.isArray(body.attach)
    ? body.attach.filter((value): value is string => typeof value === "string")
    : [];
  const detach = Array.isArray(body.detach)
    ? body.detach.filter((value): value is string => typeof value === "string")
    : [];

  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  const current = new Set(agent.skillIds ?? []);
  for (const skillId of attach) current.add(skillId);
  for (const skillId of detach) current.delete(skillId);

  const db = await getDb();
  const result = await db
    .collection<AgentDoc>("agents")
    .findOneAndUpdate(
      { _id: objectId },
      {
        $set: {
          skillIds: [...current].slice(0, 40),
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );
  if (!result) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  return Response.json({ agent: { id, skillIds: result.skillIds ?? [] } });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  const url = new URL(request.url);
  const skillId = url.searchParams.get("skillId") ?? "";
  if (!skillId.startsWith(`agent:${id}:`)) {
    return Response.json(
      { error: "Only this agent's own skills can be removed here." },
      { status: 400 },
    );
  }
  try {
    await removeSkill(skillId);
    return Response.json({ ok: true });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Delete failed" },
      { status: 400 },
    );
  }
}
