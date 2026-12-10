import { getDb } from "@/lib/db";
import { asObjectId, type ChatDoc } from "@/lib/data";
import { getSettingsFile } from "@/lib/ai/settings";
import { compactHistory } from "@/lib/ai/compaction";
import { contextStats } from "@/lib/ai/context";
import { resolveRuntimeContext } from "@/lib/ai/runtime-context";

async function findChat(key: string) {
  const db = await getDb();
  const bySlug = await db.collection<ChatDoc>("chats").findOne({ slug: key });
  if (bySlug) return bySlug;
  const objectId = asObjectId(key);
  if (!objectId) return null;
  return db.collection<ChatDoc>("chats").findOne({ _id: objectId });
}

/** Explicitly compact a chat's older turns. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const chat = await findChat(key);
  if (!chat) return Response.json({ error: "Chat not found" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as {
    providerId?: string;
    model?: string;
    quick?: boolean;
  };
  const settings = await getSettingsFile();
  const model = body.model?.trim() || settings.app.defaultModel || "";
  const runtime = resolveRuntimeContext({ request, settings: settings.app });
  const messages = chat.messages ?? [];
  const result = await compactHistory({
    messages,
    model,
    providerId: body.providerId,
    runtime,
    overrides: settings.app.contextLimits,
    existingSummary: chat.contextSummary,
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

  const db = await getDb();
  await db.collection<ChatDoc>("chats").updateOne(
    { _id: chat._id },
    {
      $set: {
        messages: result.messages,
        contextSummary: result.summary,
        compactedAt: new Date(),
        compactedCount: (chat.compactedCount ?? 0) + result.compactedCount,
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
