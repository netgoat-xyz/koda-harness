import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import {
  parseSkillFile,
  skillDescriptionFrom,
} from "@/lib/skills/frontmatter";
import type { Skill, SkillAuthor, SkillKind, SkillScope } from "@/lib/skills/types";

type AppSkillDoc = {
  _id?: ObjectId;
  id: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  /** Where the skill lives. Global skills appear in Settings → Skills. */
  scope?: SkillScope;
  /** Agent id for agent-owned skills. */
  ownerId?: string;
  /** Who wrote the skill. Dreams write "agent". */
  author?: SkillAuthor;
  /** A general workflow (skill) or recurring routine. */
  kind?: SkillKind;
  /** For routines: when it should run, in plain language. */
  trigger?: string;
  tags?: string[];
  useCount?: number;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
};

const MAX_SKILLS = 60;
const MAX_AGENT_SKILLS = 40;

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

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function scopeOf(doc: AppSkillDoc): SkillScope {
  return doc.scope === "agent" ? "agent" : "global";
}

function toSkill(doc: AppSkillDoc): Skill {
  const scope = scopeOf(doc);
  return {
    id: doc.id,
    name: doc.name,
    description: doc.description,
    source: scope === "agent" ? "agent" : "app",
    enabled: doc.enabled,
    location:
      scope === "agent"
        ? doc.author === "agent"
          ? "Made while dreaming"
          : "Given by the user"
        : "Settings → Skills",
    updatedAt: doc.updatedAt.toISOString(),
    instructions: doc.instructions,
    ...(scope === "agent" ? { author: doc.author ?? "user" } : {}),
    ...(doc.kind === "routine" ? { kind: doc.kind } : {}),
    ...(doc.trigger ? { trigger: doc.trigger } : {}),
    ...(Array.isArray(doc.tags) && doc.tags.length ? { tags: doc.tags } : {}),
    useCount: typeof doc.useCount === "number" ? doc.useCount : 0,
    ...(doc.lastUsedAt ? { lastUsedAt: doc.lastUsedAt.toISOString() } : {}),
  };
}

function normalizeSkillTags(tags: unknown) {
  if (!Array.isArray(tags)) return [];
  return [
    ...new Set(
      tags
        .map((tag) => String(tag).trim().toLowerCase().replace(/\s+/g, "-"))
        .filter((tag) => tag.length > 0 && tag.length <= 40),
    ),
  ].slice(0, 8);
}

export function normalizeAppSkillInput(input: {
  name?: unknown;
  description?: unknown;
  instructions?: unknown;
  enabled?: unknown;
  kind?: unknown;
  trigger?: unknown;
  tags?: unknown;
}) {
  let instructions =
    typeof input.instructions === "string" ? input.instructions : "";
  let name = typeof input.name === "string" ? input.name.trim() : "";
  let description =
    typeof input.description === "string" ? input.description.trim() : "";

  if (instructions.trim().startsWith("---")) {
    const parsed = parseSkillFile(instructions);
    name = name || parsed.name || "";
    description = description || parsed.description || "";
    instructions = parsed.body;
  }

  if (!name) throw new Error("A skill needs a name.");
  if (name.length > 80) throw new Error("Skill names are limited to 80 characters.");
  if (instructions.trim().length < 20) {
    throw new Error("A skill needs at least a short set of instructions.");
  }
  if (instructions.length > 60_000) {
    throw new Error("Skill instructions are limited to 60,000 characters.");
  }
  description =
    description ||
    skillDescriptionFrom({ instructions }) ||
    "A custom workspace skill.";

  const trigger =
    typeof input.trigger === "string"
      ? input.trigger.trim().slice(0, 200)
      : "";
  const requestedKind: SkillKind | null =
    input.kind === "routine"
      ? "routine"
      : input.kind === "skill"
        ? "skill"
        : null;

  return {
    name,
    description: description.slice(0, 320),
    instructions: instructions.slice(0, 60_000),
    enabled: input.enabled !== false,
    // A procedure with a cadence is a routine even when the model omits the
    // kind field; an explicit kind always wins.
    kind: requestedKind ?? (trigger ? "routine" : "skill"),
    trigger,
    tags: normalizeSkillTags(input.tags),
  };
}

async function collection() {
  const db = await getDb();
  return db.collection<AppSkillDoc>("skills");
}

/** Workspace-wide app skills. Agent-owned skills are excluded. */
export async function listAppSkills(): Promise<Skill[]> {
  return withTimeout(
    (async () => {
      try {
        const docs = await (await collection())
          .find({ scope: { $ne: "agent" } })
          .sort({ updatedAt: -1 })
          .limit(MAX_SKILLS)
          .toArray();
        return docs.map(toSkill);
      } catch {
        return [];
      }
    })(),
    [],
  );
}

/** Skills owned by one agent: dreamed by it or written for it by the user. */
export async function listAgentSkills(agentId: string): Promise<Skill[]> {
  return withTimeout(
    (async () => {
      try {
        const docs = await (await collection())
          .find({ scope: "agent", ownerId: agentId })
          .sort({ updatedAt: -1 })
          .limit(MAX_AGENT_SKILLS)
          .toArray();
        return docs.map(toSkill);
      } catch {
        return [];
      }
    })(),
    [],
  );
}

/** Global app skills with the given ids (used for agent-attached skills). */
export async function listAppSkillsByIds(ids: string[]): Promise<Skill[]> {
  if (!ids.length) return [];
  return withTimeout(
    (async () => {
      try {
        const docs = await (await collection())
          .find({ id: { $in: ids }, scope: { $ne: "agent" } })
          .limit(ids.length)
          .toArray();
        const byId = new Map(docs.map((doc) => [doc.id, toSkill(doc)]));
        // Preserve the caller's order; skip unknown ids.
        return ids
          .map((id) => byId.get(id))
          .filter((skill): skill is Skill => Boolean(skill));
      } catch {
        return [];
      }
    })(),
    [],
  );
}

export type CreateSkillOptions = {
  scope?: SkillScope;
  ownerId?: string;
  author?: SkillAuthor;
};

async function uniqueId(base: string) {
  let id = base;
  let suffix = 2;
  while (
    await withTimeout(
      (async () => {
        try {
          return Boolean(await (await collection()).findOne({ id }));
        } catch {
          return false;
        }
      })(),
      false,
      600,
    )
  ) {
    id = `${base}-${suffix++}`;
  }
  return id;
}

export async function createAppSkill(
  input: {
    name?: unknown;
    description?: unknown;
    instructions?: unknown;
    enabled?: unknown;
    kind?: unknown;
    trigger?: unknown;
    tags?: unknown;
  },
  options: CreateSkillOptions = {},
): Promise<Skill> {
  const clean = normalizeAppSkillInput(input);
  const scope: SkillScope = options.scope === "agent" ? "agent" : "global";
  if (scope === "agent" && !options.ownerId) {
    throw new Error("Agent skills need an owner.");
  }

  const siblings = await listSkillsInScope(scope, options.ownerId);
  if (
    siblings.some(
      (skill) => skill.name.toLowerCase() === clean.name.toLowerCase(),
    )
  ) {
    throw new Error(`A skill named “${clean.name}” already exists.`);
  }
  if (scope === "agent" && siblings.length >= MAX_AGENT_SKILLS) {
    throw new Error(
      "This agent already has the maximum number of skills (40). Remove one first.",
    );
  }

  const base =
    scope === "agent"
      ? `agent:${options.ownerId}:${slugify(clean.name) || "skill"}`
      : `app:${slugify(clean.name) || "skill"}`;
  const id = await uniqueId(base);

  const now = new Date();
  const doc: Omit<AppSkillDoc, "_id"> = {
    id,
    name: clean.name,
    description: clean.description,
    instructions: clean.instructions,
    enabled: clean.enabled,
    kind: clean.kind,
    ...(clean.trigger ? { trigger: clean.trigger } : {}),
    ...(clean.tags.length ? { tags: clean.tags } : {}),
    useCount: 0,
    ...(scope === "agent" ? { scope, ownerId: options.ownerId } : {}),
    ...(options.author ? { author: options.author } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const saved = await withTimeout(
    (async () => {
      try {
        await (await collection()).insertOne(doc);
        return true;
      } catch {
        return false;
      }
    })(),
    false,
    2_500,
  );
  if (!saved) {
    throw new Error("The skill could not be saved.");
  }
  return toSkill(doc as AppSkillDoc);
}

async function listSkillsInScope(scope: SkillScope, ownerId?: string) {
  const filter: Record<string, unknown> =
    scope === "agent" ? { scope, ownerId } : { scope: { $ne: "agent" } };
  return withTimeout(
    (async () => {
      try {
        const docs = await (await collection())
          .find(filter as never)
          .sort({ updatedAt: -1 })
          .limit(scope === "agent" ? MAX_AGENT_SKILLS : MAX_SKILLS)
          .toArray();
        return docs.map(toSkill);
      } catch {
        return [];
      }
    })(),
    [],
  );
}

export async function getAppSkill(id: string): Promise<Skill | null> {
  return withTimeout(
    (async () => {
      try {
        const doc = await (await collection()).findOne({ id });
        return doc ? toSkill(doc) : null;
      } catch {
        return null;
      }
    })(),
    null,
  );
}

export async function updateAppSkill(
  id: string,
  patch: {
    name?: unknown;
    description?: unknown;
    instructions?: unknown;
    enabled?: unknown;
    kind?: unknown;
    trigger?: unknown;
    tags?: unknown;
  },
): Promise<Skill | null> {
  const existing = await getAppSkill(id);
  if (!existing) return null;
  const scope = id.startsWith("agent:") ? "agent" : "global";
  const ownerId = scope === "agent" ? id.split(":")[1] : undefined;
  const clean = normalizeAppSkillInput({
    name: typeof patch.name === "string" ? patch.name : existing.name,
    description:
      typeof patch.description === "string"
        ? patch.description
        : existing.description,
    instructions:
      typeof patch.instructions === "string"
        ? patch.instructions
        : existing.instructions,
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : existing.enabled,
    // Refinements keep the existing shape unless the patch changes it.
    kind: typeof patch.kind === "string" ? patch.kind : existing.kind,
    trigger:
      typeof patch.trigger === "string"
        ? patch.trigger
        : (existing.trigger ?? ""),
    tags: Array.isArray(patch.tags) ? patch.tags : (existing.tags ?? []),
  });
  const others = (await listSkillsInScope(scope, ownerId)).filter(
    (skill) => skill.id !== id,
  );
  if (
    others.some(
      (skill) => skill.name.toLowerCase() === clean.name.toLowerCase(),
    )
  ) {
    throw new Error(`A skill named “${clean.name}” already exists.`);
  }
  const next: AppSkillDoc = {
    id,
    name: clean.name,
    description: clean.description,
    instructions: clean.instructions,
    enabled: clean.enabled,
    kind: clean.kind,
    ...(clean.trigger ? { trigger: clean.trigger } : {}),
    ...(clean.tags.length ? { tags: clean.tags } : {}),
    useCount: existing.useCount ?? 0,
    ...(existing.lastUsedAt ? { lastUsedAt: new Date(existing.lastUsedAt) } : {}),
    ...(scope === "agent" ? { scope, ownerId } : {}),
    ...(existing.author ? { author: existing.author } : {}),
    createdAt: existing.updatedAt ? new Date(existing.updatedAt) : new Date(),
    updatedAt: new Date(),
  };
  const saved = await withTimeout(
    (async () => {
      try {
        await (await collection()).updateOne(
          { id },
          {
            $set: {
              name: next.name,
              description: next.description,
              instructions: next.instructions,
              enabled: next.enabled,
              kind: next.kind,
              trigger: next.trigger ?? "",
              tags: next.tags ?? [],
              updatedAt: next.updatedAt,
            },
          },
        );
        return true;
      } catch {
        return false;
      }
    })(),
    false,
  );
  return saved ? toSkill(next) : existing;
}

/** Track that a skill was actually loaded and used, for dream refinement. */
export async function recordSkillUse(id: string): Promise<void> {
  try {
    await withTimeout(
      (async () => {
        try {
          await (await collection()).updateOne(
            { id },
            { $inc: { useCount: 1 }, $set: { lastUsedAt: new Date() } },
          );
        } catch {
          // Usage tracking is best-effort.
        }
      })(),
      undefined,
      1_200,
    );
  } catch {
    // Ignore.
  }
}

export async function deleteAppSkill(id: string): Promise<boolean> {
  return withTimeout(
    (async () => {
      try {
        const result = await (await collection()).deleteOne({ id });
        return result.deletedCount > 0;
      } catch {
        return false;
      }
    })(),
    false,
  );
}
