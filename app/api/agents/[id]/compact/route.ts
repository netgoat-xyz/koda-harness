import { ObjectId } from "mongodb";

import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc } from "@/lib/data";
import { getSettingsFile } from "@/lib/ai/settings";
import { compactHistory } from "@/lib/ai/compaction";
import { contextStats } from "@/lib/ai/context";
import { resolveRuntimeContext } from "@/lib/ai/runtime-context";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) return Response.json({ error: "Invalid agent id" }, { status: 400 });
  const db = await getDb();
  const agent = await db.collection<AgentDoc>("agents").findOne({ _id: objectId });
  if (!agent) return Response.json({ error: "Agent not found" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as {
    providerId?: string;
    model?: string;
    quick?: boolean;
  };
  const settings = await getSettingsFile();
  const model = body.model?.trim() || agent.model || settings.app.defaultModel || "";
  const runtime = resolveRuntimeContext({ request, settings: settings.app });
  const messages = agent.messages ?? [];
  const result = await compactHistory({
    messages,
    model,
    providerId: body.providerId ?? agent.providerId,
    runtime,
    overrides: settings.app.contextLimits,
    existingSummary: agent.contextSummary,
    quick: body.quick === true,
  });

  if (!result.compacted) {
    const stats = contextStats({
      messages,
      model,
      overrides: settings.app.contextLimits,
    });
    return Response.json({
      ok: true,
      compacted: false,
      ...stats,
    });
  }

  await db.collection<AgentDoc>("agents").updateOne(
    { _id: objectId as ObjectId },
    {
      $set: {
        messages: result.messages,
        contextSummary: result.summary,
        compactedAt: new Date(),
        compactedCount: (agent.compactedCount ?? 0) + result.compactedCount,
        updatedAt: new Date(),
      },
    },
  );
  const stats = contextStats({
    messages: result.messages,
    model,
    overrides: settings.app.contextLimits,
  });
  return Response.json({
    ok: true,
    compacted: true,
    removed: result.compactedCount,
    ...stats,
  });
}
