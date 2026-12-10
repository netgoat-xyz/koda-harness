import { ObjectId, type Filter } from "mongodb";
import { getDb } from "@/lib/db";
import {
  artifactGroupRecord,
  artifactRecord,
  asObjectId,
  type ArtifactDoc,
  type ArtifactGroupDoc,
} from "@/lib/data";
import { addNotification } from "@/lib/notifications-server";
import type {
  Artifact,
  ArtifactGroup,
  ArtifactKind,
  ArtifactSource,
} from "@/lib/types";
import { ARTIFACT_KINDS } from "@/lib/types";

/**
 * Server-side artifact storage: Mongo collections `artifacts` and
 * `artifactGroups`. Used by the Artifacts API and by the push_artifact tool
 * so chats and agents can file deliverables into the archive.
 */

const MAX_CONTENT_CHARS = 400_000;
const MAX_FILE_BYTES = 4_000_000;

export function normalizeArtifactKind(value: unknown): ArtifactKind {
  return ARTIFACT_KINDS.includes(value as ArtifactKind)
    ? (value as ArtifactKind)
    : "file";
}

export async function listArtifacts(workspace: string): Promise<Artifact[]> {
  const db = await getDb();
  const docs = await db
    .collection<ArtifactDoc>("artifacts")
    .find({ workspace })
    .sort({ order: 1, updatedAt: -1 })
    .limit(500)
    .toArray();
  return docs.map(artifactRecord);
}

export async function listGroups(workspace: string): Promise<ArtifactGroup[]> {
  const db = await getDb();
  const docs = await db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .find({ workspace })
    .sort({ order: 1, createdAt: 1 })
    .limit(50)
    .toArray();
  return docs.map(artifactGroupRecord);
}

export async function getArtifactDoc(id: string): Promise<ArtifactDoc | null> {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  return db.collection<ArtifactDoc>("artifacts").findOne({ _id: objectId });
}

export async function getArtifact(
  id: string,
): Promise<(Artifact & { content?: string; file?: { name: string; mime: string; size: number; data: string } }) | null> {
  const doc = await getArtifactDoc(id);
  if (!doc) return null;
  return {
    ...artifactRecord(doc),
    ...(doc.content ? { content: doc.content } : {}),
    ...(doc.file ? { file: doc.file } : {}),
  };
}

export type CreateArtifactInput = {
  workspace: string;
  title: string;
  kind?: unknown;
  description?: unknown;
  language?: unknown;
  content?: unknown;
  groupId?: unknown;
  source?: ArtifactSource;
  model?: unknown;
  starred?: unknown;
};

export async function createArtifact(
  input: CreateArtifactInput,
): Promise<Artifact> {
  const title =
    typeof input.title === "string" ? input.title.trim().slice(0, 160) : "";
  if (!title) throw new Error("An artifact needs a title.");

  const kind = normalizeArtifactKind(input.kind);
  const content =
    typeof input.content === "string"
      ? input.content.slice(0, MAX_CONTENT_CHARS)
      : "";
  if (!content && kind !== "file") {
    // Empty artifacts are allowed for "file" placeholders, but discouraged.
  }

  const db = await getDb();
  const last = await db
    .collection<ArtifactDoc>("artifacts")
    .findOne({ workspace: input.workspace }, { sort: { order: -1 } });
  const order = (last?.order ?? 0) + 1;

  let groupId: ObjectId | undefined;
  if (typeof input.groupId === "string" && input.groupId) {
    const groupObjectId = asObjectId(input.groupId);
    if (groupObjectId) {
      const group = await db
        .collection<ArtifactGroupDoc>("artifactGroups")
        .findOne({ _id: groupObjectId, workspace: input.workspace });
      if (group) groupId = groupObjectId;
    }
  }

  const now = new Date();
  const doc: Omit<ArtifactDoc, "_id"> = {
    title,
    kind,
    workspace: input.workspace,
    ...(groupId ? { groupId } : {}),
    starred: input.starred === true,
    status: "ready",
    ...(typeof input.description === "string"
      ? { description: input.description.trim().slice(0, 400) }
      : {}),
    ...(typeof input.language === "string"
      ? { language: input.language.trim().slice(0, 40) }
      : {}),
    ...(content ? { content } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(typeof input.model === "string" ? { model: input.model.slice(0, 80) } : {}),
    order,
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db
    .collection<ArtifactDoc>("artifacts")
    .insertOne(doc as ArtifactDoc);
  return artifactRecord({ ...doc, _id: inserted.insertedId } as ArtifactDoc);
}

export async function updateArtifact(
  id: string,
  patch: {
    title?: unknown;
    kind?: unknown;
    groupId?: unknown;
    starred?: unknown;
    description?: unknown;
    content?: unknown;
  },
): Promise<Artifact | null> {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof patch.title === "string") {
    const title = patch.title.trim().slice(0, 160);
    if (!title) throw new Error("The title cannot be empty.");
    set.title = title;
  }
  if (patch.kind !== undefined) set.kind = normalizeArtifactKind(patch.kind);
  if (typeof patch.starred === "boolean") set.starred = patch.starred;
  if (typeof patch.description === "string") {
    set.description = patch.description.trim().slice(0, 400);
  }
  if (typeof patch.content === "string") {
    set.content = patch.content.slice(0, MAX_CONTENT_CHARS);
  }
  if (patch.groupId !== undefined) {
    if (patch.groupId === null || patch.groupId === "") {
      set.groupId = undefined;
      await db
        .collection<ArtifactDoc>("artifacts")
        .updateOne({ _id: objectId }, { $unset: { groupId: "" } });
    } else if (typeof patch.groupId === "string") {
      const groupObjectId = asObjectId(patch.groupId);
      if (!groupObjectId) throw new Error("Group not found.");
      const group = await db
        .collection<ArtifactGroupDoc>("artifactGroups")
        .findOne({ _id: groupObjectId });
      if (!group) throw new Error("Group not found.");
      set.groupId = groupObjectId;
    }
  }

  const result = await db
    .collection<ArtifactDoc>("artifacts")
    .findOneAndUpdate({ _id: objectId }, { $set: set }, { returnDocument: "after" });
  return result ? artifactRecord(result) : null;
}

export async function deleteArtifact(id: string): Promise<boolean> {
  const objectId = asObjectId(id);
  if (!objectId) return false;
  const db = await getDb();
  const result = await db
    .collection<ArtifactDoc>("artifacts")
    .deleteOne({ _id: objectId });
  return result.deletedCount > 0;
}

export async function reorderArtifacts(
  workspace: string,
  ids: string[],
): Promise<boolean> {
  const db = await getDb();
  const bulk = db.collection<ArtifactDoc>("artifacts").initializeUnorderedBulkOp();
  let touched = 0;
  ids.forEach((id, index) => {
    const objectId = asObjectId(id);
    if (!objectId) return;
    bulk
      .find({ _id: objectId, workspace })
      .updateOne({ $set: { order: index + 1, updatedAt: new Date() } });
    touched++;
  });
  if (!touched) return false;
  await bulk.execute();
  return true;
}

/* --------------------------------- groups --------------------------------- */

export async function createGroup(
  workspace: string,
  name: string,
): Promise<ArtifactGroup> {
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new Error("A group needs a name.");
  const db = await getDb();
  const existing = await db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .findOne({ workspace, name: clean });
  if (existing) throw new Error(`A group named “${clean}” already exists.`);
  const last = await db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .findOne({ workspace }, { sort: { order: -1 } });
  const now = new Date();
  const inserted = await db.collection<ArtifactGroupDoc>("artifactGroups").insertOne({
    name: clean,
    workspace,
    order: (last?.order ?? 0) + 1,
    createdAt: now,
  } as ArtifactGroupDoc);
  return artifactGroupRecord({
    _id: inserted.insertedId,
    name: clean,
    workspace,
    order: (last?.order ?? 0) + 1,
    createdAt: now,
  });
}

export async function updateGroup(
  id: string,
  patch: { name?: unknown },
): Promise<ArtifactGroup | null> {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const set: Record<string, unknown> = {};
  if (typeof patch.name === "string") {
    const name = patch.name.trim().slice(0, 80);
    if (!name) throw new Error("A group needs a name.");
    set.name = name;
  }
  if (!Object.keys(set).length) return null;
  set.updatedAt = new Date();
  const db = await getDb();
  const result = await db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .findOneAndUpdate({ _id: objectId }, { $set: set }, { returnDocument: "after" });
  return result ? artifactGroupRecord(result) : null;
}

export async function deleteGroup(
  id: string,
  options: { deleteArtifacts?: boolean } = {},
): Promise<{ ok: boolean; moved: number; deleted: number }> {
  const objectId = asObjectId(id);
  if (!objectId) return { ok: false, moved: 0, deleted: 0 };
  const db = await getDb();
  const group = await db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .findOne({ _id: objectId });
  if (!group) return { ok: false, moved: 0, deleted: 0 };

  const filter: Filter<ArtifactDoc> = { groupId: objectId };
  if (options.deleteArtifacts) {
    const removed = await db
      .collection<ArtifactDoc>("artifacts")
      .deleteMany(filter);
    await db.collection<ArtifactGroupDoc>("artifactGroups").deleteOne({ _id: objectId });
    return { ok: true, moved: 0, deleted: removed.deletedCount };
  }
  const moved = await db
    .collection<ArtifactDoc>("artifacts")
    .updateMany(filter, { $unset: { groupId: "" }, $set: { updatedAt: new Date() } });
  await db.collection<ArtifactGroupDoc>("artifactGroups").deleteOne({ _id: objectId });
  return { ok: true, moved: moved.modifiedCount, deleted: 0 };
}

export async function reorderGroups(
  workspace: string,
  ids: string[],
): Promise<boolean> {
  const db = await getDb();
  const bulk = db
    .collection<ArtifactGroupDoc>("artifactGroups")
    .initializeUnorderedBulkOp();
  let touched = 0;
  ids.forEach((id, index) => {
    const objectId = asObjectId(id);
    if (!objectId) return;
    bulk.find({ _id: objectId, workspace }).updateOne({ $set: { order: index + 1 } });
    touched++;
  });
  if (!touched) return false;
  await bulk.execute();
  return true;
}

export { MAX_CONTENT_CHARS, MAX_FILE_BYTES };

/** Notifies the user that a chat or agent filed a new artifact. */
export async function notifyArtifactPushed(artifact: Artifact, by: string) {
  await addNotification({
    title: `Artifact pushed: ${artifact.title}`,
    body: `${by} saved a ${artifact.kind} to your artifacts.`,
    tone: "success",
  }).catch(() => undefined);
}
