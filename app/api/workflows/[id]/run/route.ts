import { asObjectId, type WorkflowDoc } from "@/lib/data";
import { getDb } from "@/lib/db";
import { runWorkflow } from "@/lib/autonomy";
import { getWorkflow } from "@/lib/workflows-server";

/**
 * Run a workflow immediately without touching its schedule. Claiming
 * `lastStatus: running` keeps the ticker from running it twice.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid workflow id" }, { status: 400 });
  }
  const db = await getDb();
  const stale = new Date(Date.now() - 15 * 60 * 1000);
  const doc = await db
    .collection<WorkflowDoc>("workflows")
    .findOneAndUpdate(
      {
        _id: objectId,
        $or: [
          { lastStatus: { $ne: "running" } },
          { lastRunAt: { $lt: stale } },
        ],
      },
      { $set: { lastStatus: "running", lastRunAt: new Date() } },
      { returnDocument: "after" },
    );
  if (!doc) {
    const exists = await getWorkflow(id);
    if (!exists) {
      return Response.json({ error: "Workflow not found" }, { status: 404 });
    }
    return Response.json(
      { error: "This workflow is already running." },
      { status: 409 },
    );
  }
  const result = await runWorkflow(doc);
  return Response.json({
    ok: result.ok,
    status: result.status,
    summary: result.summary,
    workflow: await getWorkflow(id),
  });
}
