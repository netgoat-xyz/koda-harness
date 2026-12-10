import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import type { AgentDoc, StoredMessage } from "@/lib/data";
import { modelComplete } from "@/lib/ai/completion";
import { resolveSelection } from "@/lib/ai/stream-route";
import { loadDreamingPrompt } from "@/lib/ai/system-prompts";
import { createMemory, listMemories, mergeMemoryRecords, updateMemoryRecord } from "@/lib/memories-server";
import { addNotification } from "@/lib/notifications-server";
import { MEMORY_KINDS, type Memory, type MemoryKind, type MemoryScope } from "@/lib/memory-types";
import { createAppSkill, listAgentSkills, updateAppSkill } from "@/lib/skills/store";
import type { Skill } from "@/lib/skills/types";

const DAY = 24 * 60 * 60 * 1000;
const LOCK_MS = 10 * 60 * 1000;
const MAX_ADDED = 8;
const MAX_UPDATED = 8;
/** Skills minted per dream run. */
const MAX_SKILLS_ADDED = 3;
const MAX_SKILLS_UPDATED = 3;

export type DreamResult = {
  ok: boolean;
  added: number;
  updated: number;
  merged: number;
  skipped: number;
  summary: string;
  instructions?: string;
  skillsAdded?: number;
  skillsUpdated?: number;
  skillsSkipped?: number;
  error?: string;
};

type DreamMemory = {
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

type DreamSkill = {
  action?: unknown;
  id?: unknown;
  name?: unknown;
  description?: unknown;
  instructions?: unknown;
  kind?: unknown;
  trigger?: unknown;
  tags?: unknown;
  reason?: unknown;
};

type DreamPayload = {
  summary?: unknown;
  instructions?: unknown;
  memories?: unknown;
  skills?: unknown;
};

function skipped(reason: string): DreamResult {
  return { ok: true, added: 0, updated: 0, merged: 0, skipped: 0, summary: reason };
}

function failed(error: string): DreamResult {
  return { ok: false, added: 0, updated: 0, merged: 0, skipped: 0, summary: "", error };
}

function parsePayload(text: string): DreamPayload | null {
  const cleaned = text
    .replace(/^[\s\S]*?```(?:json)?\s*/i, "")
    .replace(/\s*```[\s\S]*$/i, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as DreamPayload;
  } catch {
    return null;
  }
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function formatLogs(messages: StoredMessage[], since: Date) {
  const recent = messages.filter(
    (message) => message.createdAt.getTime() >= since.getTime(),
  );
  const source = recent.length ? recent : messages.slice(-40);
  const lines = source.slice(-80).map((message) => {
    const when = message.createdAt.toISOString();
    const body = (message.text || "").slice(0, 900);
    const attachments = (message.attachments ?? [])
      .map((attachment) => attachment.name)
      .join(", ");
    return `[${when}] ${message.role}: ${body}${
      attachments ? ` (attachments: ${attachments})` : ""
    }`;
  });
  return lines.join("\n").slice(0, 40_000);
}

function formatMemoryIndex(memories: Memory[]) {
  if (!memories.length) return "No memories are saved yet.";
  return memories
    .slice(0, 80)
    .map((memory) => {
      const tags = memory.tags.length ? ` · tags: ${memory.tags.join(", ")}` : "";
      const store =
        memory.scope === "single"
          ? `single${memory.ownerName ? ` · ${memory.ownerName}` : ""}`
          : "global";
      return `- id: ${memory.id} | ${store} | [${memory.kind}] ${memory.title}${tags} | ${memory.summary.slice(
        0,
        240,
      )} | confidence ${Math.round(memory.confidence * 100)}% | used ${memory.useCount}×`;
    })
    .join("\n");
}

function formatSkillIndex(skills: Skill[]) {
  if (!skills.length) return "No skills exist for this agent yet.";
  return skills
    .map((skill) => {
      const shape =
        skill.kind === "routine"
          ? `routine${skill.trigger ? ` · runs: ${skill.trigger}` : ""}`
          : "skill";
      const tags = skill.tags?.length ? ` · tags: ${skill.tags.join(", ")}` : "";
      return `- id: ${skill.id} | ${skill.name} | ${shape}${tags} | used ${skill.useCount ?? 0}× | ${skill.description.slice(0, 200)}`;
    })
    .join("\n");
}

function dueFor(agent: AgentDoc) {
  if (!agent.dreaming || agent.dreamSchedule === "manual") return false;
  if (
    agent.dreamingStartedAt &&
    Date.now() - agent.dreamingStartedAt.getTime() < LOCK_MS
  ) {
    return false;
  }
  if (!agent.lastDreamAt) return true;
  const interval = agent.dreamSchedule === "weekly" ? 7 * DAY : DAY;
  return Date.now() - agent.lastDreamAt.getTime() >= interval;
}

/**
 * Consolidate one agent's recent logs into long-term memories and refine its
 * own instructions. Called from the agent settings dialog ("Dream now") and
 * in the background after a scheduled agent reply.
 */
export async function runDream(
  agentId: string,
  options: { force?: boolean; signal?: AbortSignal } = {},
): Promise<DreamResult> {
  const objectId = new ObjectId(agentId);
  const db = await getDb();
  const collection = db.collection<AgentDoc>("agents");
  const agent = await collection.findOne({ _id: objectId });
  if (!agent) return failed("Agent not found.");
  if (!options.force && !dueFor(agent)) return skipped("Dreaming is not due yet.");

  const staleBefore = new Date(Date.now() - LOCK_MS);
  const lock = await collection.findOneAndUpdate(
    {
      _id: objectId,
      $or: [
        { dreamingStartedAt: { $exists: false } },
        { dreamingStartedAt: { $lt: staleBefore } },
      ],
    },
    { $set: { dreamingStartedAt: new Date() } },
  );
  if (!lock) return skipped("A dream run is already in progress.");

  try {
    const window = agent.dreamSchedule === "weekly" ? 7 * DAY : DAY;
    const since = new Date(
      Math.max(
        agent.lastDreamAt?.getTime() ?? 0,
        Date.now() - window,
      ),
    );
    const logs = formatLogs(agent.messages ?? [], since);
    // Agents see global memories plus the single memories they own.
    const memories = await listMemories({ agentId });
    const existingSkills = await listAgentSkills(agentId);
    const userText = [
      `Agent: ${agent.name} (${agent.role})`,
      `Dreaming at: ${new Date().toISOString()}`,
      "",
      "## User-written instructions",
      agent.systemPrompt?.trim() || "(none)",
      "",
      "## Current learned instructions",
      agent.learnedInstructions?.trim() || "(none)",
      "",
      "## Raw logs and notes since the last dream",
      logs || "(no new messages)",
      ...(agent.contextSummary?.trim()
        ? ["", "## Notes from compacted history", agent.contextSummary.trim()]
        : []),
      "",
      "## Saved memory index",
      formatMemoryIndex(memories),
      "",
      "## This agent's existing skills",
      formatSkillIndex(existingSkills),
    ].join("\n");

    const selection = await resolveSelection({
      providerId: agent.providerId,
      model: agent.model,
      effort: "low",
      temperature: 0.2,
    });
    const system = await loadDreamingPrompt();
    const completion = await modelComplete({
      provider: selection.provider,
      model: selection.model,
      system,
      messages: [{ role: "user", content: userText }],
      temperature: 0.2,
      maxTokens: 6000,
      signal: options.signal ?? AbortSignal.timeout(120_000),
    });
    const payload = parsePayload(completion);
    if (!payload) return failed("The model did not return a valid dream plan.");

    const summary = text(payload.summary, 600) || "Dream complete.";
    const knownIds = new Set(memories.map((memory) => memory.id));
    const entries: DreamMemory[] = Array.isArray(payload.memories)
      ? (payload.memories.filter(
          (item) => item && typeof item === "object" && !Array.isArray(item),
        ) as DreamMemory[])
      : [];

    let added = 0;
    let updated = 0;
    let merged = 0;
    let ignored = 0;
    for (const entry of entries) {
      const action = String(entry.action ?? "").toLowerCase();
      if (action === "skip") {
        ignored++;
        continue;
      }
      const memorySummary = text(entry.summary, 1200) || text(entry.title, 1200);
      if (
        !memorySummary ||
        (added >= MAX_ADDED && updated + merged >= MAX_UPDATED)
      ) {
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
          : 0.7;
      const input = {
        title: text(entry.title, 200) || memorySummary.slice(0, 80),
        summary: memorySummary,
        details: text(entry.details, 4000),
        kind,
        tags,
        confidence,
        source: `dream: ${agent.name}`,
      };
      const ids = [
        ...(Array.isArray(entry.ids) ? entry.ids : []),
        ...(typeof entry.id === "string" ? [entry.id] : []),
      ].filter(
        (value): value is string =>
          typeof value === "string" && knownIds.has(value),
      );

      if (action === "merge" && ids.length > 1) {
        if (updated + merged >= MAX_UPDATED) {
          ignored++;
          continue;
        }
        const target = memories.find((memory) => memory.id === ids[0]);
        const result = await mergeMemoryRecords(ids, {
          ...input,
          // Merges keep the first memory's store; they never promote or demote.
          ...(target ? { scope: target.scope } : {}),
          ...(target?.ownerId ? { ownerId: target.ownerId } : {}),
        });
        if (result) merged += result.removed || 1;
        else ignored++;
      } else if (action === "update" && ids.length) {
        if (updated >= MAX_UPDATED) {
          ignored++;
          continue;
        }
        const target = memories.find((memory) => memory.id === ids[0]);
        const result = await updateMemoryRecord(ids[0], {
          ...input,
          ...(target ? { scope: target.scope } : {}),
          ...(target?.ownerId ? { ownerId: target.ownerId } : {}),
        });
        if (result) updated++;
        else ignored++;
      } else if (action === "add" && added < MAX_ADDED) {
        const scope: MemoryScope =
          entry.scope === "single" || entry.scope === "global"
            ? entry.scope
            : "global";
        await createMemory({
          ...input,
          scope,
          ...(scope === "single" ? { ownerId: agentId } : {}),
        });
        added++;
      } else {
        ignored++;
      }
    }

    const learnedInstructions =
      typeof payload.instructions === "string"
        ? payload.instructions.trim().slice(0, 2000)
        : (agent.learnedInstructions ?? "");

    // Skills the agent writes for itself. Only repetitive, well-defined
    // patterns become skills — the prompt asks for exactly that.
    const skillEntries: DreamSkill[] = Array.isArray(payload.skills)
      ? (payload.skills.filter(
          (item) => item && typeof item === "object" && !Array.isArray(item),
        ) as DreamSkill[])
      : [];
    const ownedSkillIds = new Set(existingSkills.map((skill) => skill.id));
    const ownedSkills = new Map(existingSkills.map((skill) => [skill.id, skill]));
    let skillsAdded = 0;
    let skillsUpdated = 0;
    let skillsIgnored = 0;

    for (const entry of skillEntries.slice(0, MAX_SKILLS_ADDED + MAX_SKILLS_UPDATED)) {
      const action = String(entry.action ?? "").toLowerCase();
      if (action === "skip") {
        skillsIgnored++;
        continue;
      }
      const name = text(entry.name, 80);
      const instructions = text(entry.instructions, 60_000);
      if (!name || instructions.trim().length < 20) {
        skillsIgnored++;
        continue;
      }
      const skillInput = {
        name,
        description: text(entry.description, 320) || undefined,
        instructions,
        enabled: true,
        kind:
          entry.kind === "routine"
            ? "routine"
            : entry.kind === "skill"
              ? "skill"
              : undefined,
        trigger: text(entry.trigger, 200),
        tags: Array.isArray(entry.tags)
          ? entry.tags
              .filter((tag): tag is string => typeof tag === "string")
              .slice(0, 8)
          : [],
      };
      const updateId =
        action === "update" && typeof entry.id === "string" ? entry.id : null;
      if (updateId && ownedSkillIds.has(updateId) && skillsUpdated < MAX_SKILLS_UPDATED) {
        // A refinement usually omits fields it is not changing; keep the
        // existing shape and usage counters instead of wiping them.
        const existing = ownedSkills.get(updateId);
        const updated = await updateAppSkill(updateId, {
          ...skillInput,
          kind: entry.kind
            ? skillInput.kind
            : (existing?.kind ??
              (skillInput.trigger ? "routine" : "skill")),
          trigger: entry.trigger ? skillInput.trigger : (existing?.trigger ?? ""),
          tags: Array.isArray(entry.tags)
            ? skillInput.tags
            : (existing?.tags ?? []),
        }).catch(() => null);
        if (updated) skillsUpdated++;
        else skillsIgnored++;
      } else if (action === "add" && skillsAdded < MAX_SKILLS_ADDED) {
        const created = await createAppSkill(skillInput, {
          scope: "agent",
          ownerId: agentId,
          author: "agent",
        }).catch(() => null);
        if (created) skillsAdded++;
        else skillsIgnored++;
      } else {
        skillsIgnored++;
      }
    }

    await collection.updateOne(
      { _id: objectId },
      {
        $set: {
          learnedInstructions,
          lastDreamAt: new Date(),
          lastDreamSummary: summary,
          dreamCount: (agent.dreamCount ?? 0) + 1,
          updatedAt: new Date(),
        },
      },
    );

    const dreamChanged =
      added || updated || merged || skillsAdded || skillsUpdated || learnedInstructions !== (agent.learnedInstructions ?? "");
    if (dreamChanged) {
      const parts: string[] = [];
      if (added || updated || merged) {
        parts.push(
          `${added} memory kept, ${updated} updated${merged ? `, ${merged} merged` : ""}`,
        );
      }
      if (skillsAdded || skillsUpdated) {
        parts.push(`${skillsAdded + skillsUpdated} skill${skillsAdded + skillsUpdated === 1 ? "" : "s"} minted`);
      }
      if (!parts.length) parts.push("instructions refined");
      await addNotification({
        title: `${agent.name} finished dreaming`,
        body: parts.join(" · "),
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
      instructions: learnedInstructions,
      ...(skillsAdded ? { skillsAdded } : {}),
      ...(skillsUpdated ? { skillsUpdated } : {}),
      ...(skillsIgnored ? { skillsSkipped: skillsIgnored } : {}),
    };
  } catch (cause) {
    return failed(cause instanceof Error ? cause.message : "Dreaming failed.");
  } finally {
    await collection
      .updateOne(
        { _id: objectId, dreamingStartedAt: { $exists: true } },
        { $unset: { dreamingStartedAt: "" } },
      )
      .catch(() => undefined);
  }
}

/** Background hook used after an agent reply. */
export async function runDreamIfDue(agentId: string) {
  try {
    return await runDream(agentId);
  } catch {
    return skipped("Dreaming could not start.");
  }
}
