import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import {
  agentProfile,
  channelRecord,
  channelSummaryRecord,
  type AgentDoc,
  type ChannelDoc,
  type ChannelMessageDoc,
} from "@/lib/data";
import type {
  AgentProfile,
  ChannelRecord,
  ChannelSummary,
} from "@/lib/types";

const MAX_CHANNEL_AGENTS = 12;
const MAX_CHANNEL_MESSAGES = 400;

function cleanName(value: unknown) {
  return typeof value === "string"
    ? value.trim().replace(/^#+\s*/, "").slice(0, 80)
    : "";
}

export function normalizeChannelAgentIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => ObjectId.isValid(item))
        .slice(0, MAX_CHANNEL_AGENTS),
    ),
  ];
}

export async function loadAgentProfiles(
  ids: string[],
): Promise<Map<string, AgentProfile>> {
  if (!ids.length) return new Map();
  const db = await getDb();
  const objectIds = ids
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (!objectIds.length) return new Map();
  const docs = await db
    .collection<AgentDoc>("agents")
    .find({ _id: { $in: objectIds } })
    .toArray();
  return new Map(docs.map((doc) => [doc._id.toString(), agentProfile(doc)]));
}

export async function loadChannelAgents(channel: ChannelDoc): Promise<AgentDoc[]> {
  if (!channel.agentIds.length) return [];
  const db = await getDb();
  const objectIds = channel.agentIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (!objectIds.length) return [];
  const docs = await db
    .collection<AgentDoc>("agents")
    .find({ _id: { $in: objectIds } })
    .toArray();
  const order = new Map(channel.agentIds.map((id, index) => [id, index]));
  return docs.sort(
    (left, right) =>
      (order.get(left._id.toString()) ?? 99) -
      (order.get(right._id.toString()) ?? 99),
  );
}

async function hydrateParticipants(agentIds: string[]) {
  const profiles = await loadAgentProfiles(agentIds);
  return agentIds
    .map((id) => profiles.get(id))
    .filter((profile): profile is AgentProfile => Boolean(profile));
}

export async function listChannels(): Promise<ChannelSummary[]> {
  const db = await getDb();
  const docs = await db
    .collection<ChannelDoc>("channels")
    .find()
    .sort({ updatedAt: -1 })
    .toArray();
  const ids = [...new Set(docs.flatMap((doc) => doc.agentIds))];
  const profiles = await loadAgentProfiles(ids);
  return docs.map((doc) =>
    channelSummaryRecord(
      doc,
      doc.agentIds
        .map((id) => profiles.get(id))
        .filter((profile): profile is AgentProfile => Boolean(profile)),
    ),
  );
}

export async function findChannel(id: string): Promise<ChannelDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db
    .collection<ChannelDoc>("channels")
    .findOne({ _id: new ObjectId(id) });
}

export async function channelView(
  channel: ChannelDoc,
): Promise<ChannelRecord> {
  const participants = await hydrateParticipants(channel.agentIds);
  return channelRecord(channel, participants);
}

export async function createChannel(input: {
  name?: unknown;
  agentIds?: unknown;
}): Promise<ChannelRecord> {
  const name = cleanName(input.name);
  if (!name) throw new Error("A channel needs a name.");
  const agentIds = normalizeChannelAgentIds(input.agentIds);
  if (!agentIds.length) {
    throw new Error("Choose at least one agent for the channel.");
  }
  const profiles = await loadAgentProfiles(agentIds);
  if (profiles.size !== agentIds.length) {
    throw new Error("Some of those agents no longer exist.");
  }
  const db = await getDb();
  const now = new Date();
  const doc: Omit<ChannelDoc, "_id"> = {
    name,
    emoji: "💬",
    agentIds,
    messages: [],
    preview: "",
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db.collection("channels").insertOne(doc);
  const channel = { ...doc, _id: inserted.insertedId } as ChannelDoc;
  return channelRecord(
    channel,
    agentIds
      .map((id) => profiles.get(id))
      .filter((profile): profile is AgentProfile => Boolean(profile)),
  );
}

export async function updateChannel(
  id: string,
  patch: { name?: unknown; agentIds?: unknown },
): Promise<ChannelRecord | null> {
  const channel = await findChannel(id);
  if (!channel) return null;
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) throw new Error("A channel needs a name.");
    set.name = name;
  }
  if (patch.agentIds !== undefined) {
    const agentIds = normalizeChannelAgentIds(patch.agentIds);
    if (!agentIds.length) {
      throw new Error("A channel needs at least one agent.");
    }
    const profiles = await loadAgentProfiles(agentIds);
    if (profiles.size !== agentIds.length) {
      throw new Error("Some of those agents no longer exist.");
    }
    set.agentIds = agentIds;
  }
  const db = await getDb();
  const updated = await db
    .collection<ChannelDoc>("channels")
    .findOneAndUpdate(
      { _id: channel._id },
      { $set: set },
      { returnDocument: "after" },
    );
  return updated ? channelView(updated) : null;
}

export async function deleteChannel(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const db = await getDb();
  const result = await db
    .collection("channels")
    .deleteOne({ _id: new ObjectId(id) });
  return Boolean(result.deletedCount);
}

export async function appendChannelUserMessage(
  channel: ChannelDoc,
  message: ChannelMessageDoc,
): Promise<ChannelDoc> {
  const db = await getDb();
  const now = message.createdAt;
  const updated = await db
    .collection<ChannelDoc>("channels")
    .findOneAndUpdate(
      { _id: channel._id },
      {
        $push: {
          messages: {
            $each: [message],
            $slice: -MAX_CHANNEL_MESSAGES,
          },
        },
        $set: {
          preview: (message.text || "New message").slice(0, 180),
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );
  return updated ?? channel;
}

export async function appendChannelAssistantMessage(
  channelId: string,
  message: ChannelMessageDoc,
): Promise<void> {
  const db = await getDb();
  const objectId = new ObjectId(channelId);
  await db.collection<ChannelDoc>("channels").updateOne(
    { _id: objectId },
    {
      $push: {
        messages: {
          $each: [message],
          $slice: -MAX_CHANNEL_MESSAGES,
        },
      },
      $set: {
        preview: (message.text || `${message.agentName ?? "An agent"} replied`).slice(
          0,
          180,
        ),
        updatedAt: message.createdAt,
      },
    },
  );
}

const MENTION_ALL = /@(?:all|everyone|channel)\b/i;

/**
 * A plain message goes to every agent in the channel. Any `@Name` mention
 * narrows the turn to the named agents (and `@all` restores everyone).
 */
export function resolveChannelRecipients(
  text: string,
  agents: AgentDoc[],
): AgentDoc[] {
  if (!agents.length) return [];
  const names = [...agents]
    .sort((left, right) => right.name.length - left.name.length)
    .map((agent) => ({
      agent,
      pattern: new RegExp(
        `@${agent.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`,
        "i",
      ),
    }));
  const mentioned = names
    .filter(({ pattern }) => pattern.test(text))
    .map(({ agent }) => agent);
  if (mentioned.length) return mentioned;
  if (MENTION_ALL.test(text)) return agents;
  return agents;
}

export function channelHistoryFor(
  agentId: string,
  messages: ChannelMessageDoc[],
): Array<{
  role: "user" | "assistant";
  text: string;
  attachments?: ChannelMessageDoc["attachments"];
}> {
  const turns: Array<{
    role: "user" | "assistant";
    text: string;
    attachments?: ChannelMessageDoc["attachments"];
  }> = [];
  const recent = messages.slice(-48);
  let chars = 0;
  for (let index = recent.length - 1; index >= 0; index -= 1) {
    const message = recent[index];
    const text = (message.text ?? "").trim();
    if (!text && !message.attachments?.length) continue;
    if (chars + text.length > 32_000) break;
    chars += text.length;
    const own = message.role === "assistant" && message.agentId === agentId;
    const role = own ? "assistant" : "user";
    const body = own
      ? text
      : message.role === "assistant"
        ? `[${message.agentName ?? "Teammate"}] ${text}`
        : text;
    const previous = turns[0];
    if (previous && previous.role === role) {
      previous.text = `${previous.text}\n\n${body}`.trim();
      if (message.attachments?.length) {
        previous.attachments = [
          ...(previous.attachments ?? []),
          ...message.attachments,
        ];
      }
      continue;
    }
    turns.unshift({
      role,
      text: body,
      ...(message.attachments?.length
        ? { attachments: message.attachments }
        : {}),
    });
  }
  return turns;
}

export function channelContextInstructions(input: {
  channel: ChannelDoc;
  agent: AgentDoc;
  agents: AgentDoc[];
  addressedDirectly: boolean;
}) {
  const teammates = input.agents
    .filter((agent) => agent._id.toString() !== input.agent._id.toString())
    .map((agent) => `${agent.name} (${agent.role})`);
  const lines = [
    `You are in the shared channel #${input.channel.name}${
      teammates.length ? ` with teammate${teammates.length === 1 ? "" : "s"} ${teammates.join(", ")}` : ""
    }.`,
    "This is one group thread with the user and your teammates. Teammate messages are prefixed with [Name]. You only speak for yourself: never invent a teammate's message, and do not repeat what a teammate already said in the thread.",
    input.addressedDirectly
      ? "The user pinged you directly. Answer their request."
      : "The user addressed the whole channel. Contribute what your role uniquely owns, briefly. If it is not your area, say so in one line rather than padding.",
    "You can bring in a teammate with message_agent when their expertise is needed.",
  ];
  return lines.join("\n");
}
