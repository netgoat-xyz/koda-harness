import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import type {
  DuiComponentDefinition,
  DuiLifecycle,
  DuiNode,
  DuiPropSpec,
} from "@/lib/dui/types";

type StoredDefinition = {
  _id?: ObjectId;
  name: string;
  nameKey: string;
  description?: string;
  props: Record<string, DuiPropSpec>;
  template?: DuiNode;
  mode: "declarative" | "program";
  code?: string;
  version: number;
  scope: "global" | "agent";
  owner?: string;
  lifecycle?: DuiLifecycle;
  createdAt: Date;
  updatedAt: Date;
};

export type SaveDefinitionInput = {
  scope?: "conversation" | "agent" | "global";
  owner?: string;
};

/**
 * The library is an enhancement, never a dependency. A slow or unreachable
 * database must not delay an answer or block the renderer.
 */
function withTimeout<T>(promise: Promise<T>, fallback: T, ms = 2_000): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(fallback), ms);
    promise.then(finish, () => finish(fallback));
  });
}

function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toDefinition(doc: StoredDefinition): DuiComponentDefinition {
  return {
    name: doc.name,
    mode: doc.mode,
    props: doc.props,
    version: doc.version,
    ...(doc.description ? { description: doc.description } : {}),
    ...(doc.template ? { template: doc.template } : {}),
    ...(doc.code ? { code: doc.code } : {}),
    ...(doc.lifecycle ? { lifecycle: doc.lifecycle } : {}),
    ...(doc.owner ? { owner: doc.owner } : {}),
  };
}

function fingerprint(definition: DuiComponentDefinition) {
  return JSON.stringify({
    name: definition.name,
    mode: definition.mode,
    props: definition.props,
    template: definition.template,
    code: definition.code,
    description: definition.description,
  });
}

/**
 * Persists a reusable component definition. Conversation-scoped definitions
 * stay in the tool result; agent and global definitions join the library.
 */
export async function saveDuiDefinition(
  definition: DuiComponentDefinition,
  input: SaveDefinitionInput = {},
): Promise<{ definition: DuiComponentDefinition; persisted: boolean; version: number }> {
  const scope = input.scope ?? "conversation";
  if (scope === "conversation") {
    return {
      definition,
      persisted: false,
      version: definition.version,
    };
  }

  const persistScope: "global" | "agent" =
    scope === "global" ? "global" : "agent";
  const owner = persistScope === "global" ? undefined : input.owner;
  if (persistScope === "agent" && !owner) {
    return { definition, persisted: false, version: definition.version };
  }

  return withTimeout(
    saveDuiDefinitionInner(definition, persistScope, owner),
    { definition, persisted: false, version: definition.version },
    2_500,
  );
}

async function saveDuiDefinitionInner(
  definition: DuiComponentDefinition,
  persistScope: "global" | "agent",
  owner: string | undefined,
): Promise<{ definition: DuiComponentDefinition; persisted: boolean; version: number }> {
  try {
    const db = await getDb();
    const collection = db.collection<StoredDefinition>("ui_components");
    const query = {
      nameKey: definition.name.toLowerCase(),
      scope: persistScope,
      ...(owner ? { owner } : {}),
    };
    const existing = await collection.findOne(query);
    if (existing && fingerprint(toDefinition(existing)) === fingerprint(definition)) {
      return {
        definition: toDefinition(existing),
        persisted: true,
        version: existing.version,
      };
    }
    const version = existing
      ? Math.max(existing.version + 1, definition.version)
      : Math.max(1, definition.version);
    const now = new Date();
    const stored: Omit<StoredDefinition, "_id"> = {
      name: definition.name,
      nameKey: definition.name.toLowerCase(),
      props: plain(definition.props),
      mode: definition.mode,
      version,
      scope: persistScope,
      ...(definition.description ? { description: definition.description } : {}),
      ...(definition.template ? { template: plain(definition.template) } : {}),
      ...(definition.code ? { code: definition.code } : {}),
      ...(definition.lifecycle ? { lifecycle: definition.lifecycle } : {}),
      ...(owner ? { owner } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await collection.updateOne(
      query,
      { $set: stored },
      { upsert: true },
    );
    return {
      definition: { ...definition, version },
      persisted: true,
      version,
    };
  } catch {
    // The library is optional. Rendering still works from the conversation.
    return { definition, persisted: false, version: definition.version };
  }
}

export async function listDuiDefinitions(input: {
  owner?: string;
  limit?: number;
} = {}): Promise<DuiComponentDefinition[]> {
  return withTimeout(listDuiDefinitionsInner(input), [], 2_000);
}

async function listDuiDefinitionsInner(input: {
  owner?: string;
  limit?: number;
}): Promise<DuiComponentDefinition[]> {
  try {
    const db = await getDb();
    const collection = db.collection<StoredDefinition>("ui_components");
    const scopes: Array<Record<string, unknown>> = [{ scope: "global" }];
    if (input.owner) {
      scopes.push({ scope: "agent", owner: input.owner });
    }
    const docs = await collection
      .find({ $or: scopes })
      .sort({ updatedAt: -1 })
      .limit(Math.min(80, Math.max(1, input.limit ?? 60)))
      .toArray();
    return docs.map(toDefinition);
  } catch {
    return [];
  }
}

export async function getDuiDefinition(
  name: string,
  input: { owner?: string } = {},
): Promise<DuiComponentDefinition | null> {
  const definitions = await listDuiDefinitions({ owner: input.owner });
  return (
    definitions.find(
      (definition) => definition.name.toLowerCase() === name.toLowerCase(),
    ) ?? null
  );
}
