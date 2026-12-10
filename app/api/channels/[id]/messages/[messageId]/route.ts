import { getDb } from "@/lib/db";
import { channelMessageRecord, type ChannelDoc } from "@/lib/data";
import type { ToolPart, ToolTask } from "@/lib/ai/types";
import { decideApproval } from "@/lib/ai/tools";
import { findChannel } from "@/lib/channels-server";

function parseTasks(input: unknown): ToolTask[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 30)
    .map((raw, index): ToolTask | null => {
      if (!raw || typeof raw !== "object") return null;
      const item = raw as Record<string, unknown>;
      const title =
        typeof item.title === "string" ? item.title.trim().slice(0, 200) : "";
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

async function locate(id: string, messageId: string) {
  const channel = await findChannel(id);
  if (!channel) return { error: "Channel not found", status: 404 } as const;
  const message = (channel.messages ?? []).find((item) => item.id === messageId);
  if (!message?.parts) {
    return { error: "Message not found", status: 404 } as const;
  }
  return { channel, message } as const;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  const { id, messageId } = await params;
  const found = await locate(id, messageId);
  if ("error" in found) {
    return Response.json({ error: found.error }, { status: found.status });
  }
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    decision?: string;
  };
  const decision = body.decision === "rejected" ? "rejected" : "approved";
  const messageParts = found.message.parts ?? [];
  const index = messageParts.findIndex(
    (part) => part.type === "tool" && part.id === body.partId,
  );
  if (index < 0) {
    return Response.json({ error: "Tool call not found" }, { status: 404 });
  }
  const part = messageParts[index];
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
    ...(found.message.agentId ? { agentId: found.message.agentId } : {}),
    messageId,
  });
  const parts = [...messageParts];
  parts[index] = updated;
  const db = await getDb();
  await db
    .collection<ChannelDoc>("channels")
    .updateOne(
      { _id: found.channel._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: channelMessageRecord({ ...found.message, parts }),
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  const { id, messageId } = await params;
  const found = await locate(id, messageId);
  if ("error" in found) {
    return Response.json({ error: found.error }, { status: found.status });
  }
  const body = (await request.json().catch(() => ({}))) as {
    partId?: string;
    tasks?: unknown;
  };
  const messageParts = found.message.parts ?? [];
  const index = messageParts.findIndex(
    (part) => part.type === "tool" && part.id === body.partId,
  );
  if (index < 0) {
    return Response.json({ error: "Tool call not found" }, { status: 404 });
  }
  const part = messageParts[index];
  if (part.type !== "tool") {
    return Response.json({ error: "Not a tool call" }, { status: 400 });
  }
  const result =
    part.result && typeof part.result === "object"
      ? (part.result as Record<string, unknown>)
      : {};
  if (result.kind !== "tasks") {
    return Response.json(
      { error: "This tool is not a task list" },
      { status: 400 },
    );
  }
  const tasks = parseTasks(body.tasks);
  if (!tasks.length) {
    return Response.json(
      { error: "At least one task is required" },
      { status: 400 },
    );
  }
  const updated: ToolPart = { ...part, result: { ...result, tasks } };
  const parts = [...messageParts];
  parts[index] = updated;
  const db = await getDb();
  await db
    .collection<ChannelDoc>("channels")
    .updateOne(
      { _id: found.channel._id, "messages.id": messageId },
      { $set: { "messages.$.parts": parts, updatedAt: new Date() } },
    );
  return Response.json({
    message: channelMessageRecord({ ...found.message, parts }),
  });
}
