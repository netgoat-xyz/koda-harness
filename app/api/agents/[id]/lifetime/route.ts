import { asObjectId, agentRecord, type AgentDoc } from "@/lib/data";
import { getDb } from "@/lib/db";
import { wakeLifetime } from "@/lib/autonomy";

/**
 * Wake a lifetime agent now. The settings dialog uses this for "Check in now";
 * the regular scheduler handles due ticks on its own.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }
  const db = await getDb();
  const before = await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: objectId });
  if (!before) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  if (!before.lifetime?.enabled) {
    return Response.json(
      { error: "Turn on lifetime mode before checking in." },
      { status: 400 },
    );
  }

  const result = await wakeLifetime(id);
  const after = await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: objectId });
  if (!after) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  return Response.json({
    ok: result.ok,
    status: result.status,
    summary: result.summary,
    agent: agentRecord(after),
  });
}
