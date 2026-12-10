import {
  getSkillForClient,
  loadAgentSkillForClient,
  removeSkill,
  updateSkill,
} from "@/lib/skills";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const skill =
    (await loadAgentSkillForClient(id)) ?? (await getSkillForClient(id));
  if (!skill) {
    return Response.json({ error: "Skill not found" }, { status: 404 });
  }
  return Response.json({ skill });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const existing =
    (await loadAgentSkillForClient(id)) ?? (await getSkillForClient(id));
  if (!existing) {
    return Response.json({ error: "Skill not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const skill = await updateSkill(id, body);
    return Response.json({ skill });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "The skill could not be updated.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const result = await removeSkill(id);
    return Response.json(result);
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error ? cause.message : "The skill could not be deleted.",
      },
      { status: 400 },
    );
  }
}
