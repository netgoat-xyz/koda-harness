import { getDb } from "@/lib/db";
import { asObjectId, type ChatDoc } from "@/lib/data";
import type { ToolPart, ToolTask } from "@/lib/ai/types";
import { decideApproval } from "@/lib/ai/tools";

async function findChat(key: string) {
  const db = await getDb();
  const bySlug = await db.collection<ChatDoc>("chats").findOne({ slug: key });
  if (bySlug) return bySlug;
  const objectId = asObjectId(key);
  if (!objectId) return null;
  return db.collection<ChatDoc>("chats").findOne({ _id: objectId });
}

function parseTasks(input: unknown): ToolTask[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 30)
    .map((raw, index): ToolTask | null => {
      if (!raw || typeof raw !== "object") return null;
      const item = raw as Record<string, unknown>;
      const title = typeof item.title === "string" ? item.title.trim().slice(0, 200) : "";
      if (!title) return null;
      return {
        id:
          typeof item.id === "string" && item.id
            ? item.id.slice(0, 80)
            : `task-${index + 1}`,
        title,
        status:
          item.status === "done"
            ? "done"
            : item.status === "in_progress"
              ? "in_progress"
              : "pending",
      };
    })
    .filter((task): task is ToolTask => Boolean(task));
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ key: string; messageId: string }> },
) {
  const { key, messageId } = await params;
  const chat = await findChat(key);
  if (!chat) return Response.json({ error: "Chat not found" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    decision?: string;
  };
  const decision = body.decision === "rejected" ? "rejected" : "approved";
  const message = (chat.messages ?? []).find((item) => item.id === messageId);
  if (!message?.parts) {
    return Response.json({ error: "Message not found" }, { status: 404 });
  }
  const index = message.parts.findIndex(
    (part) => part.type === "tool" && part.id === body.partId,
  );
  if (index < 0) {
    return Response.json({ error: "Tool call not found" }, { status: 404 });
  }
  const part = message.parts[index];
  if (part.type !== "tool") {
    return Response.json({ error: "Not a tool call" }, { status: 400 });
  }
  if (part.state !== "pending-approval") {
    return Response.json(
      { error: "This action has already been decided" },
      { status: 409 },
    );
  }
  const updated = await decideApproval(part, decision, {
    chatId: chat._id.toString(),
    messageId,
  });
  const parts = [...message.parts];
  parts[index] = updated;
  const db = await getDb();
  await db
    .collection<ChatDoc>("chats")
    .updateOne(
      { _id: chat._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: { ...message, parts, createdAt: message.createdAt.toISOString() },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ key: string; messageId: string }> },
) {
  const { key, messageId } = await params;
  const chat = await findChat(key);
  if (!chat) return Response.json({ error: "Chat not found" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    tasks?: unknown;
  };
  const message = (chat.messages ?? []).find((item) => item.id === messageId);
  if (!message?.parts) {
    return Response.json({ error: "Message not found" }, { status: 404 });
  }
  const index = message.parts.findIndex(
    (part) => part.type === "tool" && part.id === body.partId,
  );
  if (index < 0) {
    return Response.json({ error: "Tool call not found" }, { status: 404 });
  }
  const part = message.parts[index];
  if (part.type !== "tool") {
    return Response.json({ error: "Not a tool call" }, { status: 400 });
  }
  const result =
    part.result && typeof part.result === "object"
      ? (part.result as Record<string, unknown>)
      : {};
  if (result.kind !== "tasks") {
    return Response.json({ error: "This tool is not a task list" }, { status: 400 });
  }
  const tasks = parseTasks(body.tasks);
  if (!tasks.length) {
    return Response.json({ error: "At least one task is required" }, { status: 400 });
  }
  const updated: ToolPart = {
    ...part,
    result: { ...result, tasks },
  };
  const parts = [...message.parts];
  parts[index] = updated;
  const db = await getDb();
  await db
    .collection<ChatDoc>("chats")
    .updateOne(
      { _id: chat._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: { ...message, parts, createdAt: message.createdAt.toISOString() },
  });
}
