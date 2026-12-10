import { getDb } from "@/lib/db";
import {
  asObjectId,
  chatRecord,
  chatSummary,
  type ChatDoc,
} from "@/lib/data";
import { normalizeSkillPacks } from "@/lib/skills/packs";


async function findChat(key: string) {
  const db = await getDb();
  const bySlug = await db.collection<ChatDoc>("chats").findOne({ slug: key });
  if (bySlug) return bySlug;
  const objectId = asObjectId(key);
  if (!objectId) return null;
  return db.collection<ChatDoc>("chats").findOne({ _id: objectId });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const chat = await findChat(key);
  if (!chat) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }
  return Response.json({ chat: chatRecord(chat) });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const chat = await findChat(key);
  if (!chat) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    closed?: boolean;
    skillPacks?: unknown;
  };

  const now = new Date();
  let update: {
    $set: Record<string, unknown>;
    $unset?: Record<string, "">;
  };
  if (typeof body.closed === "boolean") {
    // Closing by hand is a deliberate user action; reopening clears the lock.
    update = body.closed
      ? {
          $set: {
            closedAt: now,
            closedReason: "Closed by you.",
            closedConfidence: 1,
            closedBy: "user",
            updatedAt: now,
          },
        }
      : {
          $set: { updatedAt: now },
          $unset: {
            closedAt: "",
            closedReason: "",
            closedConfidence: "",
            closedRisk: "",
            closedBy: "",
          },
        };
  } else if (Array.isArray(body.skillPacks)) {
    // Minimal skill packs (Office / Frontend / General) for this chat.
    const packs = normalizeSkillPacks(body.skillPacks);
    update = {
      $set: { skillPacks: packs, updatedAt: now },
      ...(packs.length ? {} : { $unset: { skillPacks: "" } }),
    };
  } else {
    const title = body.title?.trim();
    if (!title) {
      return Response.json({ error: "Title is required" }, { status: 400 });
    }
    update = { $set: { title, titleSource: "manual", updatedAt: now } };
  }

  const db = await getDb();
  const result = await db
    .collection<ChatDoc>("chats")
    .findOneAndUpdate({ _id: chat._id }, update, { returnDocument: "after" });
  if (!result) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }
  return Response.json({ summary: chatSummary(result) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const chat = await findChat(key);
  if (!chat) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }
  const db = await getDb();
  await db.collection<ChatDoc>("chats").deleteOne({ _id: chat._id });
  return Response.json({ ok: true });
}
