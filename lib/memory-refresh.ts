import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import type { AgentDoc, ChatDoc, StoredMessage } from "@/lib/data";
import { modelComplete } from "@/lib/ai/completion";
import { parseJsonObject } from "@/lib/ai/json-object";
import { resolveSelection } from "@/lib/ai/stream-route";
import { loadMemoryRefreshPrompt } from "@/lib/ai/system-prompts";
import {
  createMemory,
  listMemories,
  mergeMemoryRecords,
  updateMemoryRecord,
} from "@/lib/memories-server";
import { addNotification } from "@/lib/notifications-server";
import { MEMORY_KINDS, type Memory, type MemoryKind } from "@/lib/memory-types";

const DAY = 24 * 60 * 60 * 1000;
/** How often an agent refreshes memories from chat history. */
const REFRESH_INTERVAL_MS = DAY;
/** Failed attempts wait before retrying. */
const RETRY_INTERVAL_MS = 6 * 60 * 60 * 1000;
const LOCK_MS = 10 * 60 * 1000;
const MAX_ADDED = 10;
const MAX_UPDATED = 10;
const MAX_DIGEST_CHARS = 46_000;

export type MemoryRefreshResult = {
  ok: boolean;
  added: number;
  updated: number;
  merged: number;
  skipped: number;
  summary: string;
  agentId?: string;
  agentName?: string;
  scannedChats?: number;
  error?: string;
};

type RefreshMemory = {
  action?: unknown;
  id?: unknown;
  ids?: unknown;
  scope?: unknown;
  title?: unknown;
  summary?: unknown;
  details?: unknown;
  kind?: unknown;
  tags?: unknown;
  confidence?: unknown;
  reason?: unknown;
};

function skipped(reason: string): MemoryRefreshResult {
  return {
    ok: true,
    added: 0,
    updated: 0,
    merged: 0,
    skipped: 0,
    summary: reason,
  };
}

function failed(error: string): MemoryRefreshResult {
  return {
    ok: false,
    added: 0,
    updated: 0,
    merged: 0,
    skipped: 0,
    summary: "",
    error,
  };
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function formatMemoryIndex(memories: Memory[]) {
  if (!memories.length) return "No memories are saved yet.";
  return memories
    .slice(0, 80)
    .map((memory) => {
      const store =
        memory.scope === "single"
          ? `single${memory.ownerName ? ` · ${memory.ownerName}` : ""}`
          : "global";
      const tags = memory.tags.length ? ` · tags: ${memory.tags.join(", ")}` : "";
      return `- id: ${memory.id} | ${store} | [${memory.kind}] ${memory.title}${tags} | ${memory.summary.slice(
        0,
        260,
      )} | confidence ${Math.round(memory.confidence * 100)}%`;
    })
    .join("\n");
}

function formatMessages(messages: StoredMessage[], cap: number) {
  const lines = messages
    .slice(-80)
    .map((message) => {
      const body = (message.text ?? "").replace(/\s+/g, " ").trim().slice(0, 700);
      if (!body) return "";
      const when = Number.isNaN(new Date(message.createdAt).getTime())
        ? ""
        : `[${new Date(message.createdAt).toISOString()}] `;
      const attachments = (message.attachments ?? [])
        .map((attachment) => attachment.name)
        .join(", ");
      return `${when}${message.role}: ${body}${
        attachments ? ` (attachments: ${attachments})` : ""
      }`;
    })
    .filter(Boolean)
    .join("\n");
  return lines.length > cap ? lines.slice(-cap) : lines;
}

function pushSection(sections: string[], section: string) {
  const used = sections.reduce((sum, value) => sum + value.length, 0);
  if (used >= MAX_DIGEST_CHARS) return;
  sections.push(section.slice(0, MAX_DIGEST_CHARS - used));
}

async function buildDigest(agent: AgentDoc | null) {
  const db = await getDb();
  const sections: string[] = [];
  let scannedChats = 0;
  const agentProjection = {
    name: 1,
    role: 1,
    updatedAt: 1,
    contextSummary: 1,
    messages: { $slice: agent ? -80 : -20 },
  } as const;

  if (agent) {
    const own = formatMessages(agent.messages ?? [], 22_000);
    pushSection(
      sections,
      [
        `### ${agent.name} (${agent.role}) — this agent's own thread`,
        agent.contextSummary?.trim()
          ? `Earlier context: ${agent.contextSummary.trim().slice(0, 2_500)}`
          : "",
        own || "(no messages)",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    scannedChats += 1;
  }

  const otherAgents = await db
    .collection<AgentDoc>("agents")
    .find(
      agent ? { _id: { $ne: agent._id } } : {},
      {
        projection: {
          ...agentProjection,
          messages: { $slice: agent ? -8 : -20 },
        },
      },
    )
    .sort({ updatedAt: -1 })
    .limit(agent ? 8 : 10)
    .toArray();
  for (const other of otherAgents) {
    const transcript = formatMessages(other.messages ?? [], 4_000);
    if (!transcript) continue;
    pushSection(
      sections,
      `### ${other.name} (${other.role}) — agent thread\n${transcript}`,
    );
    scannedChats += 1;
  }

  const chats = await db
    .collection<ChatDoc>("chats")
    .find(
      {},
      {
        projection: {
          title: 1,
          updatedAt: 1,
          messages: { $slice: agent ? -10 : -20 },
        },
      },
    )
    .sort({ updatedAt: -1 })
    .limit(agent ? 8 : 10)
    .toArray();
  for (const chat of chats) {
    const transcript = formatMessages(chat.messages ?? [], 2_600);
    if (!transcript) continue;
    pushSection(
      sections,
      `### Chat: ${chat.title || "Untitled"}\n${transcript}`,
    );
    scannedChats += 1;
  }

  return { digest: sections.join("\n\n"), scannedChats };
}

const inFlight = new Set<string>();

/**
 * Re-reads recent conversations and keeps what still matters. Agents write
 * global memories plus their own single memories; a workspace pass writes
 * global memories only.
 *
 * Runs manually from the memories page / agent settings and automatically
 * from the autonomy scheduler and after replies.
 */
export async function runMemoryRefresh(
  agentId?: string,
  options: { force?: boolean } = {},
): Promise<MemoryRefreshResult> {
  const key = agentId ?? "workspace";
  if (inFlight.has(key)) return skipped("A memory refresh is already running.");
  inFlight.add(key);

  const db = await getDb();
  const collection = db.collection<AgentDoc>("agents");
  const objectId = agentId && ObjectId.isValid(agentId) ? new ObjectId(agentId) : null;
  if (agentId && !objectId) {
    inFlight.delete(key);
    return failed("Invalid agent id.");
  }

  let agent: AgentDoc | null = null;
  if (objectId) {
    agent = await collection.findOne({ _id: objectId });
    if (!agent) {
      inFlight.delete(key);
      return failed("Agent not found.");
    }
    if (!options.force) {
      const lastSuccess = agent.lastMemoryRefreshAt?.getTime() ?? 0;
      const lastAttempt = agent.memoryRefreshAttemptAt?.getTime() ?? 0;
      // Successful refreshes wait a full interval; failures retry sooner.
      if (lastSuccess && Date.now() - lastSuccess < REFRESH_INTERVAL_MS) {
        inFlight.delete(key);
        return skipped("Memory was refreshed recently.");
      }
      if (
        !lastSuccess &&
        lastAttempt &&
        Date.now() - lastAttempt < RETRY_INTERVAL_MS
      ) {
        inFlight.delete(key);
        return skipped("Memory was refreshed recently.");
      }
    }
    const staleBefore = new Date(Date.now() - LOCK_MS);
    const lock = await collection.findOneAndUpdate(
      {
        _id: objectId,
        $or: [
          { memoryRefreshStartedAt: { $exists: false } },
          { memoryRefreshStartedAt: { $lt: staleBefore } },
        ],
      },
      {
        $set: {
          memoryRefreshStartedAt: new Date(),
          memoryRefreshAttemptAt: new Date(),
        },
      },
    );
    if (!lock) {
      inFlight.delete(key);
      return skipped("A memory refresh is already running for this agent.");
    }
  }

  try {
    const { digest, scannedChats } = await buildDigest(agent);
    if (!digest.trim()) {
      return skipped("There are no recent conversations to refresh from.");
    }

    // The acting agent sees global memories plus its own single memories; a
    // workspace pass reads global memories only.
    const existing = agent
      ? await listMemories({ agentId: agent._id.toString() })
      : await listMemories({ scope: "global" });
    const known = new Map(existing.map((memory) => [memory.id, memory]));

    const actor = agent
      ? `${agent.name} (${agent.role}) — it may write global and its own single memories`
      : "Workspace curator — global memories only";
    const userText = [
      `Actor: ${actor}`,
      `Refreshing at: ${new Date().toISOString()}`,
      "",
      "## Existing memories visible to this actor",
      formatMemoryIndex(existing),
      "",
      "## Recent conversations",
      digest,
    ].join("\n");

    const selection = await resolveSelection({
      providerId: agent?.providerId,
      model: agent?.model,
      effort: "low",
      temperature: 0.2,
    });
    const system = await loadMemoryRefreshPrompt();
    const completion = await modelComplete({
      provider: selection.provider,
      model: selection.model,
      system,
      messages: [{ role: "user", content: userText }],
      temperature: 0.2,
      maxTokens: 4_000,
      signal: AbortSignal.timeout(150_000),
    });
    const payload = parseJsonObject(completion);
    if (!payload) return failed("The model did not return a valid memory plan.");

    const summary = text(payload.summary, 600) || "Memory refresh complete.";
    const entries: RefreshMemory[] = Array.isArray(payload.memories)
      ? (payload.memories.filter(
          (item) => item && typeof item === "object" && !Array.isArray(item),
        ) as RefreshMemory[])
      : [];

    let added = 0;
    let updated = 0;
    let merged = 0;
    let ignored = 0;
    const source = `memory refresh: ${agent?.name ?? "workspace"}`;

    for (const entry of entries) {
      const action = String(entry.action ?? "").toLowerCase();
      if (action === "skip") {
        ignored++;
        continue;
      }
      const memorySummary = text(entry.summary, 1_200) || text(entry.title, 1_200);
      if (!memorySummary || (added >= MAX_ADDED && updated + merged >= MAX_UPDATED)) {
        ignored++;
        continue;
      }
      const kind: MemoryKind = MEMORY_KINDS.includes(entry.kind as MemoryKind)
        ? (entry.kind as MemoryKind)
        : "fact";
      const tags = Array.isArray(entry.tags)
        ? entry.tags
            .filter((tag): tag is string => typeof tag === "string")
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const confidence =
        typeof entry.confidence === "number" && Number.isFinite(entry.confidence)
          ? Math.min(1, Math.max(0, entry.confidence))
          : 0.75;
      const ids = [
        ...(Array.isArray(entry.ids) ? entry.ids : []),
        ...(typeof entry.id === "string" ? [entry.id] : []),
      ]
        .filter((id): id is string => typeof id === "string")
        .filter((id) => known.has(id));
      const input = {
        title: text(entry.title, 200) || memorySummary.slice(0, 80),
        summary: memorySummary,
        details: text(entry.details, 4_000),
        kind,
        tags,
        confidence,
        source,
      };

      if ((action === "update" || action === "merge") && ids.length) {
        const target = known.get(ids[0]);
        if (!target) {
          ignored++;
          continue;
        }
        // Refreshes never move a memory between stores.
        const inPlace = {
          ...input,
          scope: target.scope,
          ...(target.ownerId ? { ownerId: target.ownerId } : {}),
        };
        if (action === "merge" && ids.length > 1) {
          if (updated + merged >= MAX_UPDATED) {
            ignored++;
            continue;
          }
          const result = await mergeMemoryRecords(ids, inPlace);
          if (result) merged += result.removed || 1;
          else ignored++;
        } else {
          if (updated >= MAX_UPDATED) {
            ignored++;
            continue;
          }
          const result = await updateMemoryRecord(ids[0], inPlace);
          if (result) updated++;
          else ignored++;
        }
      } else if (action === "add" && added < MAX_ADDED) {
        const scope = agent && entry.scope === "single" ? "single" : "global";
        await createMemory({
          ...input,
          scope,
          ...(scope === "single" && agent ? { ownerId: agent._id.toString() } : {}),
        });
        added++;
      } else {
        ignored++;
      }
    }

    if (agent && objectId) {
      await collection.updateOne(
        { _id: objectId },
        {
          $set: {
            lastMemoryRefreshAt: new Date(),
            memoryRefreshCount: (agent.memoryRefreshCount ?? 0) + 1,
            lastMemoryRefreshSummary: summary,
            updatedAt: new Date(),
          },
          $unset: { memoryRefreshLastError: "" },
        },
      );
    }

    if (added || updated || merged) {
      await addNotification({
        title: agent
          ? `${agent.name} refreshed its memory`
          : "Workspace memories refreshed",
        body: `${added} added · ${updated} updated · ${merged} merged · ${ignored} skipped`,
        tone: "info",
      });
    }

    return {
      ok: true,
      added,
      updated,
      merged,
      skipped: ignored,
      summary,
      ...(agent ? { agentId: agent._id.toString(), agentName: agent.name } : {}),
      scannedChats,
    };
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "Memory refresh failed.";
    if (objectId) {
      await collection
        .updateOne(
          { _id: objectId },
          {
            $set: {
              memoryRefreshAttemptAt: new Date(),
              memoryRefreshLastError: message.slice(0, 500),
            },
          },
        )
        .catch(() => undefined);
    }
    return failed(message);
  } finally {
    if (objectId) {
      await collection
        .updateOne(
          { _id: objectId, memoryRefreshStartedAt: { $exists: true } },
          { $unset: { memoryRefreshStartedAt: "" } },
        )
        .catch(() => undefined);
    }
    inFlight.delete(key);
  }
}

/** A cheap due check used after replies; the scheduler uses the query below. */
export async function runMemoryRefreshIfDue(agentId: string) {
  try {
    const db = await getDb();
    const objectId = ObjectId.isValid(agentId) ? new ObjectId(agentId) : null;
    if (!objectId) return skipped("Invalid agent id.");
    const agent = await db.collection<AgentDoc>("agents").findOne({ _id: objectId });
    if (!agent) return skipped("Agent not found.");
    const lastSuccess = agent.lastMemoryRefreshAt?.getTime() ?? 0;
    const lastAttempt = agent.memoryRefreshAttemptAt?.getTime() ?? 0;
    if (lastSuccess && Date.now() - lastSuccess < REFRESH_INTERVAL_MS) {
      return skipped("Memory was refreshed recently.");
    }
    if (
      !lastSuccess &&
      lastAttempt &&
      Date.now() - lastAttempt < RETRY_INTERVAL_MS
    ) {
      return skipped("Memory was refreshed recently.");
    }
    return await runMemoryRefresh(agentId);
  } catch {
    return skipped("Memory refresh could not start.");
  }
}

/** Agents whose memories are due for a background refresh. */
export async function dueMemoryRefreshAgents(now: Date, limit = 1) {
  const db = await getDb();
  const due = new Date(now.getTime() - REFRESH_INTERVAL_MS);
  const retry = new Date(now.getTime() - RETRY_INTERVAL_MS);
  const stale = new Date(now.getTime() - LOCK_MS);
  return db
    .collection<AgentDoc>("agents")
    .find({
      $and: [
        {
          $or: [
            { lastMemoryRefreshAt: { $exists: false } },
            { lastMemoryRefreshAt: { $lte: due } },
          ],
        },
        {
          $or: [
            { memoryRefreshAttemptAt: { $exists: false } },
            { memoryRefreshAttemptAt: { $lte: retry } },
          ],
        },
        {
          $or: [
            { memoryRefreshStartedAt: { $exists: false } },
            { memoryRefreshStartedAt: { $lt: stale } },
          ],
        },
        { "messages.0": { $exists: true } },
      ],
    })
    .limit(Math.max(1, limit))
    .toArray();
}
