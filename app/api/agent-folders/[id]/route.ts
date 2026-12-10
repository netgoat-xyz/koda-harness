import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc, type AgentFolderDoc } from "@/lib/data";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid folder id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
  };
  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) {
    return Response.json({ error: "A folder needs a name." }, { status: 400 });
  }
  const db = await getDb();
  const duplicate = await db
    .collection<AgentFolderDoc>("agentFolders")
    .findOne({
      _id: { $ne: objectId },
      name: {
        $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        $options: "i",
      },
    });
  if (duplicate) {
    return Response.json(
      { error: `A folder named “${name}” already exists.` },
      { status: 409 },
    );
  }
  const folder = await db
    .collection<AgentFolderDoc>("agentFolders")
    .findOneAndUpdate(
      { _id: objectId },
      { $set: { name, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  if (!folder) {
    return Response.json({ error: "Folder not found" }, { status: 404 });
  }
  return Response.json({
    folder: {
      id: folder._id.toString(),
      name: folder.name,
      order: folder.order,
      agentCount: 0,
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
    return Response.json({ error: "Invalid folder id" }, { status: 400 });
  }
  const db = await getDb();
  const folder = await db
    .collection<AgentFolderDoc>("agentFolders")
    .findOneAndDelete({ _id: objectId });
  if (!folder) {
    return Response.json({ error: "Folder not found" }, { status: 404 });
  }
  // Agents stay; they just return to their unfiled sections.
  await db
    .collection<AgentDoc>("agents")
    .updateMany({ folderId: objectId }, { $unset: { folderId: "" } });
  return Response.json({ ok: true });
}
