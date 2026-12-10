import {
  deleteArtifact,
  getArtifact,
  updateArtifact,
} from "@/lib/artifacts-server";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const artifact = await getArtifact(id);
  if (!artifact) {
    return Response.json({ error: "Artifact not found" }, { status: 404 });
  }
  return Response.json({ artifact });
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const artifact = await updateArtifact(id, body);
    if (!artifact) {
      return Response.json({ error: "Artifact not found" }, { status: 404 });
    }
    return Response.json({ artifact });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Update failed" },
      { status: 400 },
    );
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const ok = await deleteArtifact(id);
  if (!ok) {
    return Response.json({ error: "Artifact not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
