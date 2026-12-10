import { after } from "next/server";
import { getDb } from "@/lib/db";
import {
  asObjectId,
  type AgentDoc,
  type StoredMessage,
} from "@/lib/data";
import type {
  Attachment,
  ChatMessage,
  ReasoningEffort,
} from "@/lib/ai/types";
import { parseAttachments } from "@/lib/ai/attachments";
import {
  buildSystemPrompt,
  streamReply,
} from "@/lib/ai/stream-route";
import { getSettingsFile } from "@/lib/ai/settings";
import { compactHistory } from "@/lib/ai/compaction";
import { prepareHistoryMedia } from "@/lib/ai/media";
import { runDreamIfDue } from "@/lib/dreaming";
import { runMemoryRefreshIfDue } from "@/lib/memory-refresh";
import { resolveRuntimeContext } from "@/lib/ai/runtime-context";
import { resolveUiScope } from "@/lib/dui/scopes";
import { CHIEF_OF_STAFF_TAG } from "@/lib/types";

function displayText(text: string, attachments: Attachment[]) {
  if (text.trim()) return text.trim();
  return attachments.map((attachment) => attachment.name).join(", ");
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    attachments?: unknown;
    providerId?: string;
    model?: string;
    effort?: string;
    temperature?: number;
    regenerate?: boolean;
    editMessageId?: string;
  };

  let attachments: Attachment[] = [];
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
  if (text.length > 32_000) {
    return Response.json({ error: "Message is too long" }, { status: 400 });
  }

  const db = await getDb();
  const agent = await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: objectId });
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }

  const now = new Date();
  const messages = agent.messages ?? [];
  let nextMessages: StoredMessage[] = messages;

  if (body.editMessageId) {
    const index = messages.findIndex(
      (message) => message.id === body.editMessageId,
    );
    if (index < 0) {
      return Response.json({ error: "Message not found" }, { status: 404 });
    }
    if (messages[index].role !== "user") {
      return Response.json(
        { error: "Only your own messages can be edited" },
        { status: 400 },
      );
    }
    if (!text) {
      return Response.json({ error: "Message text is required" }, { status: 400 });
    }
    nextMessages = [
      ...messages.slice(0, index),
      {
        ...messages[index],
        text,
        attachments: attachments.length ? attachments : undefined,
        createdAt: now,
      },
    ];
  } else if (body.regenerate) {
    nextMessages = [...messages];
    while (
      nextMessages.length &&
      nextMessages[nextMessages.length - 1].role === "assistant"
    ) {
      nextMessages.pop();
    }
    if (!nextMessages.some((message) => message.role === "user")) {
      return Response.json(
        { error: "There is no message to regenerate" },
        { status: 400 },
      );
    }
  } else {
    if (!text) {
      return Response.json({ error: "Message text is required" }, { status: 400 });
    }
    nextMessages = [
      ...messages,
      {
        id: crypto.randomUUID(),
        role: "user",
        text,
        createdAt: now,
        ...(attachments.length ? { attachments } : {}),
      },
    ];
  }

  const effort =
    typeof body.effort === "string" &&
    ["off", "low", "medium", "high", "max"].includes(body.effort)
      ? (body.effort as ReasoningEffort)
      : undefined;

  const settings = await getSettingsFile();
  const runtime = resolveRuntimeContext({ request, settings: settings.app });
  const compaction = await compactHistory({
    messages: nextMessages,
    model: body.model?.trim() || agent.model || settings.app.defaultModel || "",
    providerId: body.providerId ?? agent.providerId,
    runtime,
    overrides: settings.app.contextLimits,
    existingSummary: agent.contextSummary,
  });
  const persistedMessages = compaction.messages;

  await db.collection<AgentDoc>("agents").updateOne(
    { _id: objectId },
    {
      $set: {
        messages: persistedMessages,
        message:
          text.slice(0, 180) || agent.message || "Thinking…",
        unread: false,
        updatedAt: now,
        ...(compaction.compacted
          ? {
              contextSummary: compaction.summary,
              compactedAt: new Date(),
              compactedCount: (agent.compactedCount ?? 0) + compaction.compactedCount,
            }
          : {}),
        ...(typeof body.providerId === "string"
          ? { providerId: body.providerId }
          : {}),
        ...(typeof body.model === "string" ? { model: body.model } : {}),
        ...(effort ? { effort } : {}),
        ...(typeof body.temperature === "number"
          ? { temperature: body.temperature }
          : {}),
      },
    },
  );

  const systemPrompt = await buildSystemPrompt({
    file: settings,
    request,
    agent: {
      name: agent.name,
      role: agent.role,
      systemPrompt: agent.systemPrompt,
      learnedInstructions: agent.learnedInstructions,
    },
    summary: compaction.summary,
  });

  const firstUser = persistedMessages.findIndex(
    (message) => message.role === "user",
  );
  const history = (firstUser >= 0 ? persistedMessages.slice(firstUser) : []).map(
    (message): ChatMessage => ({
      ...message,
      createdAt: message.createdAt.toISOString(),
    }),
  );

  // Every user turn is converted for the model, and the description is cached
  // on the stored attachment so later turns never re-send the raw media.
  const { history: modelHistory, notices } = await prepareHistoryMedia({
    history: history.map((message) => ({ ...message })),
    ref: settings.app.describeModel,
    onDescribed: async (messageId, described) => {
      const stored = persistedMessages.find((message) => message.id === messageId);
      if (!stored?.attachments) return;
      const texts = new Map(described.map((item) => [item.attachmentId, item.text]));
      const attachments = stored.attachments.map((attachment) =>
        texts.has(attachment.id)
          ? { ...attachment, describedText: texts.get(attachment.id) }
          : attachment,
      );
      await db.collection<AgentDoc>("agents").updateOne(
        { _id: objectId, "messages.id": messageId },
        { $set: { "messages.$.attachments": attachments } },
      );
    },
  });

  const isChief = agent.tags?.includes(CHIEF_OF_STAFF_TAG) ?? false;
  const contextInstructions = [
    agent.container?.enabled
      ? `You have a personal workstation: a persistent Linux container (${agent.container.image}) reachable through run_code. Treat it as your own machine — write files, run and re-run code, and keep work-in-progress there between messages. Push finished results into the user's Artifacts with push_artifact, optionally reading them straight from your workstation.`
      : "",
    isChief
      ? `You are the workspace's Chief of Staff: the coordination point other agents report to. Handoffs from other agents appear in this chat as "[Handoff from …]" messages — decide, delegate back, or surface them to the user, and keep the workspace moving.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const assistantId = crypto.randomUUID();
  // Keep the agent's memories current without blocking the reply. The helper
  // checks its own cadence and lock, so this is cheap on most messages.
  after(async () => {
    await runMemoryRefreshIfDue(id);
  });
  if (agent.dreaming && agent.dreamSchedule !== "manual") {
    after(async () => {
      await runDreamIfDue(id);
    });
  }
  return streamReply({
    request,
    history: modelHistory,
    notices,
    providerId: body.providerId ?? agent.providerId,
    model: body.model ?? agent.model,
    effort: effort ?? agent.effort,
    temperature:
      typeof body.temperature === "number"
        ? body.temperature
        : agent.temperature,
    systemPrompt,
    messageId: assistantId,
    ...(contextInstructions ? { contextInstructions } : {}),
    toolContext: {
      agentId: id,
      agentName: agent.name,
      agentTags: agent.tags ?? [],
      scope: resolveUiScope(`${agent.role} ${agent.systemPrompt ?? ""}`),
      ...(agent.container?.enabled
        ? { containerImage: agent.container.image }
        : {}),
    },
    onFinal: async (message) => {
      const stored: StoredMessage = {
        ...message,
        createdAt: new Date(message.createdAt),
      };
      await db.collection<AgentDoc>("agents").updateOne(
        { _id: objectId },
        {
          $push: { messages: stored },
          $set: {
            message: (message.text || "New reply").slice(0, 180),
            unread: false,
            updatedAt: new Date(),
          },
        },
      );
    },
  });
}
