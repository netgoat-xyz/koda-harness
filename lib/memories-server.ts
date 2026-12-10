import { ObjectId, type Filter } from "mongodb";
import { getDb } from "@/lib/db";
import { memoryRecord, type AgentDoc, type MemoryDoc } from "@/lib/data";
import { normalizeMemoryInput, normalizeTags } from "@/lib/memory-normalize";
import {
  configuredEmbedding,
  cosineSimilarity,
  embedMemories,
  embedMemory,
  embedTexts,
} from "@/lib/ai/embeddings";
import {
  formatMemoryContext,
  memoryQueryTerms,
  memorySimilarity,
  rankMemories,
} from "@/lib/memory-search";
import type {
  Memory,
  MemoryInput,
  MemoryKind,
  MemoryScope,
  MemorySearchResult,
} from "@/lib/memory-types";
import { MEMORY_KINDS } from "@/lib/memory-types";

/** Embeddings are optional: a failed helper call must never break a save. */
async function attachEmbedding(id: string, memory: Memory) {
  try {
    const vector = await embedMemory(memory);
    if (!vector) return;
    const db = await getDb();
    await db
      .collection<MemoryDoc>("memories")
      .updateOne({ _id: new ObjectId(id) }, { $set: { embedding: vector } });
  } catch {
    // Keyword search still works without a vector.
  }
}

/**
 * What one actor can recall:
 * - an agent sees every global memory plus its own single memories;
 * - a plain chat sees global memories only.
 */
export function memoryVisibilityFilter(agentId?: string): Filter<MemoryDoc> {
  return agentId
    ? {
        $or: [
          { scope: { $ne: "single" } },
          { scope: "single", ownerId: agentId },
        ],
      }
    : { scope: { $ne: "single" } };
}

/** Resolve owning agent names in one query for list and search views. */
async function attachOwnerNames(memories: Memory[]): Promise<Memory[]> {
  const ids = [
    ...new Set(
      memories
        .map((memory) => memory.ownerId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (!ids.length) return memories;
  const valid = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (!valid.length) return memories;
  const db = await getDb();
  const agents = await db
    .collection<AgentDoc>("agents")
    .find({ _id: { $in: valid } }, { projection: { name: 1 } })
    .toArray();
  const names = new Map(agents.map((agent) => [agent._id.toString(), agent.name]));
  return memories.map((memory) =>
    memory.ownerId && names.has(memory.ownerId)
      ? { ...memory, ownerName: names.get(memory.ownerId) }
      : memory,
  );
}

export async function listMemories(
  options: {
    /** Filter to one store. */
    scope?: MemoryScope;
    /** Single memories owned by this agent. */
    ownerId?: string;
    /** Everything this agent can recall (global + own single). */
    agentId?: string;
    limit?: number;
  } = {},
): Promise<Memory[]> {
  const clauses: Record<string, unknown>[] = [];
  if (options.scope === "single") clauses.push({ scope: "single" });
  else if (options.scope === "global") clauses.push({ scope: { $ne: "single" } });
  if (options.ownerId) clauses.push({ ownerId: options.ownerId });
  if (options.agentId) clauses.push(memoryVisibilityFilter(options.agentId));
  const filter = clauses.length ? { $and: clauses } : {};
  const limit = Math.min(
    500,
    Math.max(1, Math.round(options.limit ?? 500)),
  );

  const db = await getDb();
  const docs = await db
    .collection<MemoryDoc>("memories")
    .find(filter)
    .sort({ pinned: -1, updatedAt: -1, createdAt: -1 })
    .limit(limit)
    .toArray();
  return attachOwnerNames(docs.map(memoryRecord));
}

async function findDuplicateMemory(
  normalized: ReturnType<typeof normalizeMemoryInput>,
) {
  const db = await getDb();
  const filter: Filter<MemoryDoc> =
    normalized.scope === "single"
      ? { scope: "single", ownerId: normalized.ownerId }
      : { scope: { $ne: "single" } };
  const docs = await db
    .collection<MemoryDoc>("memories")
    .find(filter)
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(150)
    .toArray();
  return (
    docs
      .map(memoryRecord)
      .find(
        (memory) =>
          memorySimilarity(memory, normalized) >= 0.72 ||
          memory.text.trim().toLowerCase() === normalized.text.trim().toLowerCase(),
      ) ?? null
  );
}

function longer(a: string, b: string) {
  return a.trim().length >= b.trim().length ? a : b;
}

/**
 * Creates a memory, or refreshes the existing near-duplicate instead. This is
 * what keeps repeated saves and repeated dream/refresh passes from piling up
 * near-identical notes.
 */
export async function createMemory(input: MemoryInput): Promise<Memory> {
  const normalized = normalizeMemoryInput(input);
  const duplicate = await findDuplicateMemory(normalized);
  if (duplicate) {
    const refreshed = await updateMemoryRecord(duplicate.id, {
      title: normalized.title,
      summary: longer(normalized.summary, duplicate.summary),
      details: longer(normalized.details, duplicate.details),
      kind: normalized.kind,
      scope: duplicate.scope,
      ...(duplicate.ownerId ? { ownerId: duplicate.ownerId } : {}),
      tags: [...duplicate.tags, ...normalized.tags],
      confidence: Math.max(duplicate.confidence, normalized.confidence),
      source: normalized.source || duplicate.source,
    });
    if (refreshed) return refreshed;
  }

  const now = new Date();
  const db = await getDb();
  const inserted = await db
    .collection<Omit<MemoryDoc, "_id">>("memories")
    .insertOne({
      ...normalized,
      date: now.toISOString().slice(0, 10),
      createdAt: now,
      updatedAt: now,
      lastConfirmedAt: now,
      pinned: false,
      useCount: 0,
    });
  const doc = await db
    .collection<MemoryDoc>("memories")
    .findOne({ _id: inserted.insertedId });
  if (!doc) throw new Error("Memory could not be saved");
  const memory = memoryRecord(doc);
  await attachEmbedding(memory.id, memory);
  return memory;
}

export async function updateMemoryRecord(
  id: string,
  input: MemoryInput,
): Promise<Memory | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  const objectId = new ObjectId(id);
  const existingDoc = await db
    .collection<MemoryDoc>("memories")
    .findOne({ _id: objectId });
  if (!existingDoc) return null;
  const existing = memoryRecord(existingDoc);
  const normalized = normalizeMemoryInput({
    title: input.title ?? (input.text ? undefined : existing.title),
    summary: input.summary ?? (input.text ? undefined : existing.summary),
    details: input.details ?? existing.details,
    text: input.text,
    kind: input.kind ?? existing.kind,
    scope: input.scope ?? existing.scope,
    ownerId: input.ownerId ?? existing.ownerId,
    tags: input.tags ?? existing.tags,
    confidence: input.confidence ?? existing.confidence,
    source: input.source ?? existing.source,
  });
  const now = new Date();
  const { ownerId, ...rest } = normalized;
  const set: Record<string, unknown> = {
    ...rest,
    updatedAt: now,
    lastConfirmedAt: now,
  };
  if (ownerId) set.ownerId = ownerId;
  const result = await db.collection<MemoryDoc>("memories").findOneAndUpdate(
    { _id: objectId },
    {
      ...(ownerId ? {} : { $unset: { ownerId: "" } }),
      $set: set,
    },
    { returnDocument: "after" },
  );
  if (!result) return null;
  const memory = memoryRecord(result);
  await attachEmbedding(memory.id, memory);
  return memory;
}

/** Used by refresh passes when two memories should become one. */
export async function mergeMemoryRecords(
  ids: string[],
  input: MemoryInput,
): Promise<{ memory: Memory; removed: number } | null> {
  const wanted = ids.filter((id) => ObjectId.isValid(id));
  if (!wanted.length) return null;
  const db = await getDb();
  const docs = await db
    .collection<MemoryDoc>("memories")
    .find({ _id: { $in: wanted.map((id) => new ObjectId(id)) } })
    .toArray();
  if (!docs.length) return null;

  const order = new Map(wanted.map((id, index) => [id, index]));
  docs.sort(
    (a, b) =>
      (order.get(a._id.toString()) ?? 999) -
        (order.get(b._id.toString()) ?? 999) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const target = docs[0];
  const targetMemory = memoryRecord(target);
  const tags = normalizeTags([
    ...targetMemory.tags,
    ...(input.tags ?? []),
    ...docs.flatMap((doc) => doc.tags ?? []),
  ]);
  const details = [
    targetMemory.details,
    ...docs.slice(1).map((doc) => doc.details ?? ""),
    input.details ?? "",
  ]
    .filter(Boolean)
    .filter((value, index, all) => all.indexOf(value) === index)
    .join("\n\n")
    .slice(0, 8_000);
  const memory = await updateMemoryRecord(target._id.toString(), {
    title: input.title?.trim() || targetMemory.title,
    summary: input.summary?.trim() || targetMemory.summary,
    details,
    kind: input.kind ?? targetMemory.kind,
    // Merging never moves a memory across stores.
    scope: targetMemory.scope,
    ...(targetMemory.ownerId ? { ownerId: targetMemory.ownerId } : {}),
    tags,
    confidence: Math.max(
      targetMemory.confidence,
      ...docs.map((doc) => memoryRecord(doc).confidence),
      input.confidence ?? 0,
    ),
    source: input.source || targetMemory.source || `merged: ${docs.length} memories`,
  });
  if (!memory) return null;

  const removeIds = docs
    .filter((doc) => !doc._id.equals(target._id))
    .map((doc) => doc._id);
  if (removeIds.length) {
    await db
      .collection<MemoryDoc>("memories")
      .deleteMany({ _id: { $in: removeIds } });
  }
  return { memory, removed: removeIds.length };
}

export async function deleteMemoryRecord(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const db = await getDb();
  const result = await db
    .collection<MemoryDoc>("memories")
    .deleteOne({ _id: new ObjectId(id) });
  return Boolean(result.deletedCount);
}

function searchFilter(input: {
  query: string;
  tags: string[];
  kinds: MemoryKind[];
  scope?: MemoryScope;
}): Filter<MemoryDoc> {
  const conditions: Record<string, unknown>[] = [];
  const terms = memoryQueryTerms(input.query).slice(0, 10);
  for (const term of terms) {
    const regex = { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    conditions.push(
      { title: regex },
      { summary: regex },
      { details: regex },
      { text: regex },
      { tags: regex },
    );
  }
  const filter: Record<string, unknown> = {};
  if (input.kinds.length) filter.kind = { $in: input.kinds };
  if (input.tags.length) filter.tags = { $in: input.tags };
  if (input.scope === "single") filter.scope = "single";
  else if (input.scope === "global") filter.scope = { $ne: "single" };
  if (conditions.length) filter.$or = conditions;
  return filter as Filter<MemoryDoc>;
}

export async function searchMemories(input: {
  query?: string;
  tags?: string[];
  kinds?: string[];
  scope?: string;
  /** The agent recalling; omit for a plain chat (global only). */
  agentId?: string;
  limit?: number;
  includeDetails?: boolean;
}): Promise<{
  query: string;
  memories: MemorySearchResult[];
  context: string;
}> {
  const query = (input.query ?? "").trim().slice(0, 300);
  const tags = normalizeTags(input.tags ?? []);
  const kinds = (input.kinds ?? []).filter((kind): kind is MemoryKind =>
    (MEMORY_KINDS as readonly string[]).includes(kind),
  );
  const scope: MemoryScope | undefined =
    input.scope === "single" || input.scope === "global"
      ? input.scope
      : undefined;
  const limit = Math.min(20, Math.max(1, Math.round(input.limit ?? 8)));
  const db = await getDb();
  const visibility = memoryVisibilityFilter(input.agentId);
  const filter = searchFilter({
    query,
    tags,
    kinds,
    scope,
  });
  const bounded =
    Object.keys(filter).length > 0
      ? { $and: [visibility, filter] }
      : visibility;

  let docs = await db
    .collection<MemoryDoc>("memories")
    .find(bounded)
    .sort({ pinned: -1, updatedAt: -1, createdAt: -1 })
    .limit(80)
    .toArray();

  if (query && docs.length < 8) {
    const recent = await db
      .collection<MemoryDoc>("memories")
      .find(bounded)
      .sort({ pinned: -1, updatedAt: -1, createdAt: -1 })
      .limit(30)
      .toArray();
    const seen = new Set(docs.map((doc) => doc._id.toString()));
    docs = [
      ...docs,
      ...recent.filter((doc) => !seen.has(doc._id.toString())),
    ];
  }

  const similarities = new Map<string, number>();
  if (query && !tags.length && !kinds.length) {
    try {
      const selection = await configuredEmbedding();
      if (selection) {
        const queryVectors = await embedTexts(
          selection.provider,
          selection.model,
          [query],
        );
        const queryVector = queryVectors?.[0];
        if (queryVector) {
          const embeddedDocs = await db
            .collection<MemoryDoc>("memories")
            .find({ $and: [bounded, { embedding: { $exists: true, $ne: [] } }] })
            .limit(150)
            .toArray();
          const seen = new Set(docs.map((doc) => doc._id.toString()));
          const nearest = embeddedDocs
            .map((doc) => ({
              doc,
              similarity: cosineSimilarity(queryVector, doc.embedding ?? []),
            }))
            .filter((item) => item.similarity > 0.15)
            .sort((a, b) => b.similarity - a.similarity)
            .slice(0, 8);
          for (const item of nearest) {
            const id = item.doc._id.toString();
            similarities.set(id, item.similarity);
            if (!seen.has(id)) docs.push(item.doc);
          }
        }
      }
    } catch {
      // Semantic search is an enhancement; lexical ranking remains available.
    }
  }

  const ranked = rankMemories(docs.map(memoryRecord), query, limit, similarities);
  if (ranked.length) {
    await db.collection<MemoryDoc>("memories").updateMany(
      { _id: { $in: ranked.map((memory) => new ObjectId(memory.id)) } },
      { $inc: { useCount: 1 }, $set: { lastUsedAt: new Date() } },
    );
  }
  const withUsage = ranked.map((memory) => ({
    ...memory,
    useCount: memory.useCount + 1,
    lastUsedAt: new Date().toISOString(),
  }));
  const withNames = (await attachOwnerNames(withUsage)) as MemorySearchResult[];

  return {
    query,
    memories: withNames,
    context: formatMemoryContext(withNames, input.includeDetails !== false),
  };
}

export async function reindexMemoryEmbeddings(): Promise<{
  embedded: number;
  total: number;
  skipped: number;
  error?: string;
}> {
  try {
    const selection = await configuredEmbedding();
    if (!selection) {
      return {
        embedded: 0,
        total: 0,
        skipped: 0,
        error: "Choose an embedding model in Settings → Models first.",
      };
    }
    const memories = await listMemories();
    if (!memories.length) return { embedded: 0, total: 0, skipped: 0 };
    const vectors = await embedMemories(memories);
    if (!vectors) {
      return {
        embedded: 0,
        total: memories.length,
        skipped: memories.length,
        error: "The embedding model did not return usable vectors.",
      };
    }
    const db = await getDb();
    let embedded = 0;
    for (let index = 0; index < memories.length; index++) {
      const vector = vectors[index];
      if (!vector) continue;
      await db
        .collection<MemoryDoc>("memories")
        .updateOne(
          { _id: new ObjectId(memories[index].id) },
          { $set: { embedding: vector } },
        );
      embedded++;
    }
    return {
      embedded,
      total: memories.length,
      skipped: memories.length - embedded,
    };
  } catch (cause) {
    return {
      embedded: 0,
      total: 0,
      skipped: 0,
      error: cause instanceof Error ? cause.message : "Could not re-embed memories.",
    };
  }
}

export async function getMemoryIndex(limit = 5, agentId?: string) {
  const memories = await listMemories({
    agentId,
    limit: Math.min(12, Math.max(1, limit)),
  });
  if (!memories.length) return "";
  return memories
    .map((memory) => {
      const tags = memory.tags.length ? ` [${memory.tags.join(", ")}]` : "";
      const scope =
        memory.scope === "single"
          ? `single${memory.ownerName ? ` · ${memory.ownerName}` : ""}`
          : "global";
      return `- (${scope}) [${memory.kind}] ${memory.title}${tags}: ${memory.summary.slice(
        0,
        120,
      )}`;
    })
    .join("\n");
}
