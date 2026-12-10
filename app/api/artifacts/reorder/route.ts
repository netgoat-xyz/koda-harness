import { asObjectId, type ArtifactDoc } from "@/lib/data";
import { getDb } from "@/lib/db";

/** Manual ordering for the Artifacts page: POST { ids: string[] }. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    workspace?: unknown;
    ids?: unknown;
  };
  const workspace =
    (typeof body.workspace === "string" && body.workspace.trim()) || "The Place";
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((id): id is string => typeof id === "string")
    : [];
  if (!ids.length) {
    return Response.json({ error: "ids is required" }, { status: 400 });
  }

  const db = await getDb();
  // Anything not in the list keeps a stable position after the listed ones.
  const listedIds = ids
    .map((id) => asObjectId(id))
    .filter((objectId): objectId is NonNullable<typeof objectId> =>
      Boolean(objectId),
    );
  const unlisted = await db
    .collection<ArtifactDoc>("artifacts")
    .find({
      workspace,
      ...(listedIds.length ? { _id: { $nin: listedIds } } : {}),
    })
    .sort({ updatedAt: -1 })
    .limit(500)
    .toArray();
  const fullOrder = [...ids, ...unlisted.map((doc) => doc._id.toString())];

  const bulk = db.collection<ArtifactDoc>("artifacts").initializeUnorderedBulkOp();
  let touched = 0;
  fullOrder.forEach((id, index) => {
    const objectId = asObjectId(id);
    if (!objectId) return;
    bulk
      .find({ _id: objectId, workspace })
      .updateOne({ $set: { order: index + 1, updatedAt: new Date() } });
    touched++;
  });
  if (!touched) {
    return Response.json({ error: "Nothing to reorder" }, { status: 400 });
  }
  await bulk.execute();
  return Response.json({ ok: true });
}
