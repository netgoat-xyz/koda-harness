import { getDb } from "@/lib/db";
import {
  asObjectId,
  toTitle,
  type ChatDoc,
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
import { generateChatTitle } from "@/lib/ai/title";
import { prepareHistoryMedia } from "@/lib/ai/media";
import { resolveRuntimeContext } from "@/lib/ai/runtime-context";
import { EFFORTS } from "@/lib/ai/providers";
import { compactHistory } from "@/lib/ai/compaction";
import { normalizeSkillPacks } from "@/lib/skills/packs";

async function findChat(key: string) {
  const db = await getDb();
  const bySlug = await db.collection<ChatDoc>("chats").findOne({ slug: key });
  if (bySlug) return bySlug;
  const objectId = asObjectId(key);
  if (!objectId) return null;
  return db.collection<ChatDoc>("chats").findOne({ _id: objectId });
}

function toMessage(message: StoredMessage): ChatMessage {
  return {
    ...message,
    createdAt: message.createdAt.toISOString(),
  };
}

function displayText(text: string, attachments: Attachment[]) {
  if (text.trim()) return text.trim();
  if (attachments.length) {
    return attachments.map((attachment) => attachment.name).join(", ");
  }
  return "";
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const chat = await findChat(key);
  if (!chat) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }
  if (chat.closedAt) {
    return Response.json(
      { error: "This chat was closed. Reopen it to keep chatting." },
      { status: 409 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    attachments?: unknown;
    providerId?: string;
    model?: string;
    effort?: ReasoningEffort;
    temperature?: number;
    regenerate?: boolean;
    editMessageId?: string;
    /** Run an ephemeral agent swarm instead of a single turn. */
    swarm?: boolean;
    /** Minimal skill packs (Office / Frontend / General) for this chat. */
    skillPacks?: unknown;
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

  const rawText = typeof body.text === "string" ? body.text : "";
  const text = displayText(rawText, attachments);
  if (text.length > 32_000) {
    return Response.json({ error: "Message is too long" }, { status: 400 });
  }

  const db = await getDb();
  const now = new Date();
  const messages = chat.messages ?? [];
  let nextMessages: StoredMessage[] = messages;
  let updatedUser: StoredMessage | null = null;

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
    updatedUser = {
      ...messages[index],
      text,
      attachments: attachments.length ? attachments : undefined,
      createdAt: now,
    };
    nextMessages = [...messages.slice(0, index), updatedUser];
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
    updatedUser = {
      id: crypto.randomUUID(),
      role: "user",
      text,
      createdAt: now,
      ...(attachments.length ? { attachments } : {}),
    };
    nextMessages = [...messages, updatedUser];
  }

  const firstUserText =
    nextMessages.find((message) => message.role === "user")?.text ?? "";
  // Keep a deterministic title until the model returns a generated one.
  const title =
    !chat.title || chat.title === "New Chat" ? toTitle(firstUserText) : chat.title;
  const shouldRename = title !== chat.title;

  const settings = await getSettingsFile();
  const runtime = resolveRuntimeContext({ request, settings: settings.app });
  const effort =
    typeof body.effort === "string" && EFFORTS.includes(body.effort)
      ? (body.effort as ReasoningEffort)
      : undefined;

  // Only title the first exchange, and never replace a title the user chose.
  const canGenerateTitle =
    chat.titleSource !== "manual" &&
    chat.titleSource !== "ai" &&
    !messages.some((message) => message.role === "assistant");
  const titlePromise = canGenerateTitle
    ? generateChatTitle({
        userText: firstUserText,
        providerId: body.providerId,
        model: body.model,
        runtime,
      })
    : null;

  const compaction = await compactHistory({
    messages: nextMessages,
    model: body.model?.trim() || settings.app.defaultModel || "",
    providerId: body.providerId,
    runtime,
    overrides: settings.app.contextLimits,
    existingSummary: chat.contextSummary,
  });
  const persistedMessages = compaction.messages;

  const saved = await db.collection<ChatDoc>("chats").findOneAndUpdate(
    { _id: chat._id },
    {
      $set: {
        messages: persistedMessages,
        updatedAt: now,
        ...(shouldRename ? { title } : {}),
        ...(Array.isArray(body.skillPacks)
          ? { skillPacks: normalizeSkillPacks(body.skillPacks) }
          : {}),
        ...(compaction.compacted
          ? {
              contextSummary: compaction.summary,
              compactedAt: new Date(),
              compactedCount: (chat.compactedCount ?? 0) + compaction.compactedCount,
            }
          : {}),
      },
    },
    { returnDocument: "after" },
  );
  if (!saved) {
    return Response.json({ error: "Chat not found" }, { status: 404 });
  }

  const systemPrompt = await buildSystemPrompt({
    file: settings,
    runtime,
    summary: compaction.summary,
  });
  const assistantId = crypto.randomUUID();
  const history = persistedMessages.map(toMessage);
  const { history: modelHistory, notices } = await prepareHistoryMedia({
    history: history.map((message) => ({ ...message })),
    ref: settings.app.describeModel,
    onDescribed: async (messageId, described) => {
      const stored = (saved.messages ?? []).find(
        (message) => message.id === messageId,
      );
      if (!stored?.attachments) return;
      const texts = new Map(described.map((item) => [item.attachmentId, item.text]));
      const attachments = stored.attachments.map((attachment) =>
        texts.has(attachment.id)
          ? { ...attachment, describedText: texts.get(attachment.id) }
          : attachment,
      );
      await db.collection<ChatDoc>("chats").updateOne(
        { _id: chat._id, "messages.id": messageId },
        { $set: { "messages.$.attachments": attachments } },
      );
    },
  });

  const chatPacks = Array.isArray(body.skillPacks)
    ? normalizeSkillPacks(body.skillPacks)
    : (saved.skillPacks ?? []);

  return streamReply({
    request,
    history: modelHistory,
    notices,
    providerId: body.providerId,
    model: body.model,
    effort,
    temperature:
      typeof body.temperature === "number" ? body.temperature : undefined,
    systemPrompt,
    messageId: assistantId,
    swarm: body.swarm === true,
    toolContext: {
      chatId: String(chat._id),
      ...(chat.workspace ? { workspace: chat.workspace } : {}),
      scope: "general",
      ...(chatPacks.length ? { chatPacks } : {}),
    },
    onFinal: async (message) => {
      const stored: StoredMessage = {
        ...message,
        createdAt: new Date(message.createdAt),
      };
      await db.collection<ChatDoc>("chats").updateOne(
        { _id: chat._id },
        {
          $push: { messages: stored },
          $set: { updatedAt: new Date() },
        },
      );

      if (titlePromise) {
        try {
          const generated = await titlePromise;
          // Conditional update: a rename during the stream wins over us.
          await db.collection<ChatDoc>("chats").updateOne(
            { _id: chat._id, title },
            {
              $set: {
                ...(generated ? { title: generated } : {}),
                titleSource: generated ? "ai" : "auto",
                updatedAt: new Date(),
              },
            },
          );
        } catch {
          // Titles are cosmetic; the reply is already saved.
        }
      }
    },
  });
}
