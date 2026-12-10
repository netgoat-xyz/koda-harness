import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc } from "@/lib/data";
import type { ToolPart, ToolTask } from "@/lib/ai/types";
import { decideApproval } from "@/lib/ai/tools";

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

async function findAgent(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  return db.collection<AgentDoc>("agents").findOne({ _id: objectId });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  const { id, messageId } = await params;
  const agent = await findAgent(id);
  if (!agent) return Response.json({ error: "Agent not found" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    decision?: string;
  };
  const decision = body.decision === "rejected" ? "rejected" : "approved";
  const message = (agent.messages ?? []).find((item) => item.id === messageId);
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
    agentId: agent._id.toString(),
    messageId,
  });
  const parts = [...message.parts];
  parts[index] = updated;
  const db = await getDb();
  await db
    .collection<AgentDoc>("agents")
    .updateOne(
      { _id: agent._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: { ...message, parts, createdAt: message.createdAt.toISOString() },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  const { id, messageId } = await params;
  const agent = await findAgent(id);
  if (!agent) return Response.json({ error: "Agent not found" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    tasks?: unknown;
  };
  const message = (agent.messages ?? []).find((item) => item.id === messageId);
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
    .collection<AgentDoc>("agents")
    .updateOne(
      { _id: agent._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: { ...message, parts, createdAt: message.createdAt.toISOString() },
  });
}
