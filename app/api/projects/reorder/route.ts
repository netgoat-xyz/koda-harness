import { asObjectId, type ProjectDoc } from "@/lib/data";
import { getDb } from "@/lib/db";

/** Manual ordering for the Projects page: POST { ids: string[] }. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    workspace?: unknown;
    ids?: unknown;
  };
  const workspace =
    (typeof body.workspace === "string" && body.workspace.trim()) || undefined;
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((id): id is string => typeof id === "string")
    : [];
  if (!ids.length) {
    return Response.json({ error: "ids is required" }, { status: 400 });
  }

  const db = await getDb();
  const listedIds = ids
    .map((id) => asObjectId(id))
    .filter((objectId): objectId is NonNullable<typeof objectId> =>
      Boolean(objectId),
    );
  // Anything not in the list keeps a stable position after the listed ones,
  // so legacy docs without an order never jump ahead of a manual sort.
  const unlisted = await db
    .collection<ProjectDoc>("projects")
    .find({
      ...(workspace ? { workspace } : {}),
      ...(listedIds.length ? { _id: { $nin: listedIds } } : {}),
    })
    .sort({ createdAt: 1 })
    .limit(500)
    .toArray();
  const fullOrder = [
    ...ids,
    ...unlisted.map((doc) => doc._id.toString()),
  ];

  const bulk = db
    .collection<ProjectDoc>("projects")
    .initializeUnorderedBulkOp();
  let touched = 0;
  fullOrder.forEach((id, index) => {
    const objectId = asObjectId(id);
    if (!objectId) return;
    bulk
      .find({ _id: objectId, ...(workspace ? { workspace } : {}) })
      .updateOne({ $set: { order: index + 1 } });
    touched++;
  });
  if (!touched) {
    return Response.json({ error: "Nothing to reorder" }, { status: 400 });
  }
  await bulk.execute();
  return Response.json({ ok: true });
}
