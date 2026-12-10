import {
  deleteGroup,
  reorderGroups,
  updateGroup,
} from "@/lib/artifacts-server";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  // Reorder: PATCH { ids: [...] } on the groups collection.
  if (Array.isArray(body.ids)) {
    const workspace =
      (typeof body.workspace === "string" && body.workspace.trim()) || "The Place";
    const ids = body.ids.filter((value): value is string => typeof value === "string");
    const ok = await reorderGroups(workspace, ids);
    if (!ok) {
      return Response.json({ error: "Nothing to reorder" }, { status: 400 });
    }
    return Response.json({ ok: true });
  }

  try {
    const group = await updateGroup(id, body);
    if (!group) {
      return Response.json({ error: "Group not found" }, { status: 404 });
    }
    return Response.json({ group });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Update failed" },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const url = new URL(request.url);
  const deleteArtifacts = url.searchParams.get("deleteArtifacts") === "1";
  const result = await deleteGroup(id, { deleteArtifacts });
  if (!result.ok) {
    return Response.json({ error: "Group not found" }, { status: 404 });
  }
  return Response.json(result);
}
