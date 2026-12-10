import {
  asObjectId,
  chatSummary,
  type ChatDoc,
  type ProjectDoc,
} from "@/lib/data";
import { getDb } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid project id" }, { status: 400 });
  }
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>("projects")
    .findOne({ _id: objectId });
  if (!project) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }
  const chats = await db
    .collection<ChatDoc>("chats")
    .find({ projectId: objectId })
    .sort({ updatedAt: -1 })
    .toArray();
  return Response.json(
    {
      project: {
        id: project._id.toString(),
        name: project.name,
        workspace: project.workspace,
        chats: chats.map(chatSummary),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid project id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as { name?: string };
  const name = body.name?.trim();
  if (!name) {
    return Response.json({ error: "Project name is required" }, { status: 400 });
  }

  const db = await getDb();
  const result = await db
    .collection<ProjectDoc>("projects")
    .findOneAndUpdate(
      { _id: objectId },
      { $set: { name } },
      { returnDocument: "after" },
    );
  if (!result) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }
  return Response.json({
    project: {
      id: result._id.toString(),
      name: result.name,
      workspace: result.workspace,
    },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid project id" }, { status: 400 });
  }
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>("projects")
    .findOne({ _id: objectId });
  if (!project) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }
  // Chats survive; they just leave the project.
  await db
    .collection<ChatDoc>("chats")
    .updateMany({ projectId: objectId }, { $unset: { projectId: "" } });
  await db.collection<ProjectDoc>("projects").deleteOne({ _id: objectId });
  return Response.json({ ok: true });
}
