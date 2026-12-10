import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import {
  asObjectId,
  type AgentDoc,
  type WorkflowDoc,
  workflowRecord,
} from "@/lib/data";
import type { Workflow, WorkflowCadence } from "@/lib/types";

/**
 * Scheduled agent work. A workflow is a named instruction assigned to one
 * agent, with a cadence and a next-run timestamp. The scheduler claims due
 * rows atomically, runs them as real agent turns, and records the result.
 */

export const WORKFLOW_CADENCES: WorkflowCadence[] = [
  "once",
  "hourly",
  "daily",
  "weekly",
  "custom",
];

export const MIN_CUSTOM_MINUTES = 15;
export const MAX_CUSTOM_MINUTES = 10_080; // one week

const CADENCE_MINUTES: Record<Exclude<WorkflowCadence, "custom">, number> = {
  hourly: 60,
  daily: 24 * 60,
  weekly: 7 * 24 * 60,
  once: 0,
};

export function cadenceMinutes(
  cadence: WorkflowCadence,
  everyMinutes?: number,
) {
  if (cadence === "custom") {
    const value = Math.floor(Number(everyMinutes) || 0);
    if (!Number.isFinite(value)) return MIN_CUSTOM_MINUTES;
    return Math.min(
      MAX_CUSTOM_MINUTES,
      Math.max(MIN_CUSTOM_MINUTES, value),
    );
  }
  return CADENCE_MINUTES[cadence] ?? 0;
}

/** Human-readable cadence, used by the API/tool layer and the UI. */
export function cadenceLabel(
  cadence: WorkflowCadence,
  everyMinutes?: number,
) {
  if (cadence === "once") return "Once";
  if (cadence === "hourly") return "Every hour";
  if (cadence === "daily") return "Every day";
  if (cadence === "weekly") return "Every week";
  const minutes = cadenceMinutes("custom", everyMinutes);
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "Every day" : `Every ${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "Every hour" : `Every ${hours} hours`;
  }
  return `Every ${minutes} minutes`;
}

/** The first run when the workflow is created. */
export function firstRunAt(
  cadence: WorkflowCadence,
  everyMinutes: number | undefined,
  requested: Date | null,
  now = new Date(),
) {
  if (requested && Number.isFinite(requested.getTime())) {
    return requested;
  }
  if (cadence === "once") {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }
  return new Date(now.getTime() + cadenceMinutes(cadence, everyMinutes) * 60_000);
}

/**
 * Advance from the scheduled time, not from whenever the tick happened, so a
 * daily 09:00 workflow stays at 09:00 even if the server wakes at 09:04.
 */
export function advanceRunAt(
  previous: Date,
  cadence: WorkflowCadence,
  everyMinutes: number | undefined,
  now = new Date(),
) {
  const step = cadenceMinutes(cadence, everyMinutes) * 60_000;
  if (cadence === "once" || step <= 0) return null;
  let next = previous.getTime() + step;
  if (next <= now.getTime()) {
    const missed = Math.floor((now.getTime() - next) / step) + 1;
    next += missed * step;
  }
  return new Date(next);
}

function cleanName(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

function cleanInstructions(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 8_000) : "";
}

export function normalizeCadence(value: unknown): WorkflowCadence | null {
  return typeof value === "string" &&
    WORKFLOW_CADENCES.includes(value as WorkflowCadence)
    ? (value as WorkflowCadence)
    : null;
}

function normalizeEveryMinutes(value: unknown, cadence: WorkflowCadence) {
  if (cadence !== "custom") return undefined;
  return cadenceMinutes("custom", typeof value === "number" ? value : Number(value));
}

export async function listWorkflows(): Promise<Workflow[]> {
  const db = await getDb();
  const docs = await db
    .collection<WorkflowDoc>("workflows")
    .find()
    .sort({ enabled: -1, nextRunAt: 1, createdAt: 1 })
    .limit(200)
    .toArray();
  return docs.map(workflowRecord);
}

export async function getWorkflow(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  const doc = await db
    .collection<WorkflowDoc>("workflows")
    .findOne({ _id: objectId });
  return doc ? workflowRecord(doc) : null;
}

async function resolveAgent(agentId: unknown) {
  const objectId = asObjectId(typeof agentId === "string" ? agentId : "");
  if (!objectId) return null;
  const db = await getDb();
  return db.collection<AgentDoc>("agents").findOne({ _id: objectId });
}

export type WorkflowInput = {
  name?: unknown;
  instructions?: unknown;
  agentId?: unknown;
  cadence?: unknown;
  everyMinutes?: unknown;
  runAt?: unknown;
  enabled?: unknown;
};

export async function createWorkflow(input: WorkflowInput): Promise<Workflow> {
  const name = cleanName(input.name);
  const instructions = cleanInstructions(input.instructions);
  const cadence = normalizeCadence(input.cadence) ?? "daily";
  const everyMinutes = normalizeEveryMinutes(input.everyMinutes, cadence);
  if (!name) throw new Error("Give the workflow a name.");
  if (!instructions) throw new Error("Describe what the agent should do.");
  const agent = await resolveAgent(input.agentId);
  if (!agent) throw new Error("Choose an agent to run this workflow.");

  const now = new Date();
  const requested =
    typeof input.runAt === "string" || input.runAt instanceof Date
      ? new Date(input.runAt)
      : null;
  const nextRunAt = firstRunAt(cadence, everyMinutes, requested, now);

  const db = await getDb();
  const doc: Omit<WorkflowDoc, "_id"> = {
    name,
    instructions,
    agentId: agent._id,
    agentName: agent.name,
    cadence,
    ...(everyMinutes ? { everyMinutes } : {}),
    nextRunAt,
    enabled: input.enabled !== false,
    createdBy: "user",
    lastSummary: "",
    runCount: 0,
    failures: 0,
    history: [],
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db.collection("workflows").insertOne(doc);
  return workflowRecord({ ...doc, _id: inserted.insertedId });
}

export async function updateWorkflow(
  id: string,
  input: WorkflowInput,
): Promise<Workflow | null> {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  const collection = db.collection<WorkflowDoc>("workflows");
  const existing = await collection.findOne({ _id: objectId });
  if (!existing) return null;

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const name = cleanName(input.name);
    if (!name) throw new Error("Give the workflow a name.");
    set.name = name;
  }
  if (input.instructions !== undefined) {
    const instructions = cleanInstructions(input.instructions);
    if (!instructions) throw new Error("Describe what the agent should do.");
    set.instructions = instructions;
  }
  if (input.agentId !== undefined) {
    const agent = await resolveAgent(input.agentId);
    if (!agent) throw new Error("Choose an agent to run this workflow.");
    set.agentId = agent._id;
    set.agentName = agent.name;
  }
  if (input.cadence !== undefined) {
    const cadence = normalizeCadence(input.cadence);
    if (!cadence) throw new Error("Choose a valid cadence.");
    set.cadence = cadence;
  }
  if (input.everyMinutes !== undefined || input.cadence !== undefined) {
    const cadence = (set.cadence as WorkflowCadence | undefined) ?? existing.cadence;
    const everyMinutes = normalizeEveryMinutes(
      input.everyMinutes ?? existing.everyMinutes,
      cadence,
    );
    set.everyMinutes = everyMinutes;
  }
  if (input.enabled !== undefined) set.enabled = input.enabled === true;

  const cadence = (set.cadence as WorkflowCadence | undefined) ?? existing.cadence;
  const everyMinutes =
    (set.everyMinutes as number | undefined) ?? existing.everyMinutes;
  const now = new Date();
  const requested =
    typeof input.runAt === "string" || input.runAt instanceof Date
      ? new Date(input.runAt)
      : null;
  // Rescheduling, re-enabling a stale row, or editing a once workflow should
  // produce a run time in the future.
  const needsNext =
    requested !== null ||
    input.cadence !== undefined ||
    input.everyMinutes !== undefined ||
    (input.enabled === true && existing.nextRunAt.getTime() <= now.getTime()) ||
    (cadence === "once" && existing.cadence !== "once");
  if (needsNext) {
    set.nextRunAt = firstRunAt(cadence, everyMinutes, requested, now);
  }

  const updated = await collection.findOneAndUpdate(
    { _id: objectId },
    { $set: set },
    { returnDocument: "after" },
  );
  return updated ? workflowRecord(updated) : null;
}

export async function deleteWorkflow(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return false;
  const db = await getDb();
  const result = await db
    .collection("workflows")
    .deleteOne({ _id: objectId });
  return result.deletedCount > 0;
}

/** Flip a row to running and advance its schedule. Atomic claim for the ticker. */
export async function claimDueWorkflows(now: Date, limit = 4) {
  const db = await getDb();
  const collection = db.collection<WorkflowDoc>("workflows");
  // A run that died mid-flight should not block its schedule forever.
  const stale = new Date(now.getTime() - 15 * 60 * 1000);
  const claimable = {
    $or: [
      { lastStatus: { $ne: "running" as const } },
      { lastRunAt: { $lt: stale } },
    ],
  };
  const due = await collection
    .find({
      enabled: true,
      nextRunAt: { $lte: now },
      ...claimable,
    })
    .sort({ nextRunAt: 1 })
    .limit(limit)
    .toArray();

  const claimed: WorkflowDoc[] = [];
  for (const doc of due) {
    const next = advanceRunAt(
      doc.nextRunAt,
      doc.cadence,
      doc.everyMinutes,
      now,
    );
    const result = await collection.findOneAndUpdate(
      {
        _id: doc._id,
        enabled: true,
        nextRunAt: { $lte: now },
        ...claimable,
      },
      {
        $set: {
          lastStatus: "running",
          lastRunAt: now,
          updatedAt: now,
          ...(next && next.getTime() > now.getTime()
            ? { nextRunAt: next }
            : { enabled: false }),
        },
      },
      { returnDocument: "after" },
    );
    if (result) claimed.push(result);
  }
  return claimed;
}

export async function recordWorkflowRun(
  id: string,
  run: { status: "success" | "error"; summary: string },
) {
  const objectId = asObjectId(id);
  if (!objectId) return;
  const summary = run.summary.slice(0, 600);
  const now = new Date();
  const db = await getDb();
  const collection = db.collection<WorkflowDoc>("workflows");
  await collection.updateOne(
    { _id: objectId },
    {
      $set: {
        lastStatus: run.status,
        lastSummary: run.status === "success" ? summary : "",
        lastError: run.status === "error" ? summary : "",
        updatedAt: now,
      },
      $inc: {
        runCount: 1,
        ...(run.status === "error" ? { failures: 1 } : { failures: 0 }),
      },
      $push: {
        history: {
          $each: [{ at: now, status: run.status, summary }],
          $slice: -8,
        },
      },
    },
  );

  // Five consecutive failures usually means a bad key or a broken mount.
  // Pause instead of burning a request every hour.
  if (run.status === "error") {
    const after = await collection.findOne({ _id: objectId });
    if (after && (after.failures ?? 0) >= 5 && after.enabled) {
      await collection.updateOne(
        { _id: objectId },
        { $set: { enabled: false, updatedAt: new Date() } },
      );
    }
  }
}

/** Agents create their own schedules through the manage_schedules tool. */
export async function createAgentWorkflow(input: {
  agent: AgentDoc;
  name: unknown;
  instructions: unknown;
  cadence: unknown;
  everyMinutes?: unknown;
  runAt?: unknown;
  targetAgent?: AgentDoc;
}): Promise<Workflow> {
  const name = cleanName(input.name);
  const instructions = cleanInstructions(input.instructions);
  const cadence = normalizeCadence(input.cadence) ?? "daily";
  const everyMinutes = normalizeEveryMinutes(input.everyMinutes, cadence);
  if (!name) throw new Error("Give the schedule a name.");
  if (!instructions) throw new Error("Describe what the agent should do.");
  const agent = input.targetAgent ?? input.agent;
  const db = await getDb();
  const active = await db.collection<WorkflowDoc>("workflows").countDocuments({
    agentId: agent._id,
    enabled: true,
  });
  if (active >= 20) {
    throw new Error(
      `${agent.name} already has 20 active schedules. Pause or cancel one first.`,
    );
  }
  const now = new Date();
  const requested =
    typeof input.runAt === "string" || input.runAt instanceof Date
      ? new Date(input.runAt)
      : null;
  const nextRunAt = firstRunAt(cadence, everyMinutes, requested, now);
  const doc: Omit<WorkflowDoc, "_id"> = {
    name,
    instructions,
    agentId: agent._id,
    agentName: agent.name,
    cadence,
    ...(everyMinutes ? { everyMinutes } : {}),
    nextRunAt,
    enabled: true,
    createdBy: "agent",
    createdByAgentId: input.agent._id,
    lastSummary: "",
    runCount: 0,
    failures: 0,
    history: [],
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db.collection("workflows").insertOne(doc);
  return workflowRecord({ ...doc, _id: inserted.insertedId });
}

export async function findAgentByIdOrName(value: string) {
  const db = await getDb();
  const objectId = asObjectId(value);
  if (objectId) {
    const byId = await db.collection<AgentDoc>("agents").findOne({ _id: objectId });
    if (byId) return byId;
  }
  return db
    .collection<AgentDoc>("agents")
    .findOne({ name: { $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
}

export async function setWorkflowEnabled(id: string, enabled: boolean) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  const now = new Date();
  const existing = await db
    .collection<WorkflowDoc>("workflows")
    .findOne({ _id: objectId });
  if (!existing) return null;
  const nextRunAt =
    enabled && existing.nextRunAt.getTime() <= now.getTime()
      ? firstRunAt(existing.cadence, existing.everyMinutes, null, now)
      : existing.nextRunAt;
  const updated = await db
    .collection<WorkflowDoc>("workflows")
    .findOneAndUpdate(
      { _id: objectId },
      { $set: { enabled, nextRunAt, updatedAt: now } },
      { returnDocument: "after" },
    );
  return updated ? workflowRecord(updated) : null;
}

export function workflowObjectId(id: string): ObjectId | null {
  return asObjectId(id);
}
