import { after } from "next/server";
import type { ChannelMessageDoc } from "@/lib/data";
import { parseAttachments } from "@/lib/ai/attachments";
import {
  appendChannelUserMessage,
  findChannel,
  loadChannelAgents,
  resolveChannelRecipients,
} from "@/lib/channels-server";
import { streamChannelReply } from "@/lib/channels-stream";
import { runMemoryRefreshIfDue } from "@/lib/memory-refresh";

function displayText(text: string, attachments: ReturnType<typeof parseAttachments>) {
  if (text.trim()) return text.trim();
  return attachments.map((attachment) => attachment.name).join(", ");
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const channel = await findChannel(id);
  if (!channel) {
    return Response.json({ error: "Channel not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    text?: unknown;
    attachments?: unknown;
  };
  let attachments;
  try {
    attachments = parseAttachments(body.attachments);
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Invalid attachments" },
      { status: 413 },
    );
  }
  const text = displayText(
    typeof body.text === "string" ? body.text : "",
    attachments,
  );
  if (!text) {
    return Response.json({ error: "Message text is required" }, { status: 400 });
  }
  if (text.length > 32_000) {
    return Response.json({ error: "Message is too long" }, { status: 400 });
  }

  const agents = await loadChannelAgents(channel);
  if (!agents.length) {
    return Response.json(
      { error: "Add an agent to this channel before sending a message." },
      { status: 400 },
    );
  }
  const recipients = resolveChannelRecipients(text, agents);
  if (!recipients.length) {
    return Response.json(
      { error: "No agent in this channel matches that ping." },
      { status: 400 },
    );
  }

  const now = new Date();
  const userMessage: ChannelMessageDoc = {
    id: crypto.randomUUID(),
    role: "user",
    text,
    createdAt: now,
    ...(attachments.length ? { attachments } : {}),
  };
  const updated = await appendChannelUserMessage(channel, userMessage);
  const updatedAgents = await loadChannelAgents(updated);
  const updatedRecipients = updatedAgents.filter((agent) =>
    recipients.some((recipient) => recipient._id.equals(agent._id)),
  );

  after(async () => {
    await Promise.allSettled(
      updatedRecipients.map((agent) =>
        runMemoryRefreshIfDue(agent._id.toString()),
      ),
    );
  });

  return streamChannelReply({
    request,
    channel: updated,
    agents: updatedAgents,
    recipients: updatedRecipients,
  });
}
