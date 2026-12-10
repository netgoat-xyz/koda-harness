import { getDb } from "@/lib/db";
import {
  agentRecord,
  asObjectId,
  type AgentDoc,
  type ChannelDoc,
  type WorkflowDoc,
} from "@/lib/data";
import { CHIEF_OF_STAFF_TAG } from "@/lib/types";
import { CONTAINER_DEFAULTS } from "@/lib/containers/server";
import { defaultLifetimeNext } from "@/lib/autonomy";
import { stopContainer, workstationKey } from "@/lib/containers/server";
import { deleteAppSkill, listAgentSkills } from "@/lib/skills/store";

const DEFAULT_CONTAINER_IMAGE = CONTAINER_DEFAULTS.image;

async function findAgent(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  return db.collection<AgentDoc>("agents").findOne({ _id: objectId });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  return Response.json({ agent: agentRecord(agent) });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    unread?: boolean;
    message?: string;
    role?: string;
    name?: string;
    providerId?: string;
    model?: string;
    systemPrompt?: string;
    temperature?: number;
    effort?: string;
    dreaming?: boolean;
    dreamSchedule?: string;
    learnedInstructions?: string;
    tags?: unknown;
    container?: unknown;
    skillIds?: unknown;
    lifetime?: unknown;
    folderId?: unknown;
  };

  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof body.unread === "boolean") set.unread = body.unread;
  if (typeof body.message === "string" && body.message.trim()) {
    set.message = body.message.trim();
  }
  if (typeof body.role === "string") {
    const role = body.role.trim();
    if (!role) {
      return Response.json({ error: "Role cannot be empty" }, { status: 400 });
    }
    set.role = role;
  }
  if (typeof body.name === "string") {
    const name = body.name.trim();
    if (!name) {
      return Response.json({ error: "Name cannot be empty" }, { status: 400 });
    }
    set.name = name;
  }
  if (typeof body.providerId === "string") {
    set.providerId = body.providerId.trim() || undefined;
  }
  if (typeof body.model === "string") {
    set.model = body.model.trim() || undefined;
  }
  if (typeof body.systemPrompt === "string") {
    set.systemPrompt = body.systemPrompt.slice(0, 8000);
  }
  if (
    typeof body.temperature === "number" &&
    Number.isFinite(body.temperature)
  ) {
    set.temperature = Math.min(2, Math.max(0, body.temperature));
  }
  if (
    typeof body.effort === "string" &&
    ["off", "low", "medium", "high", "max"].includes(body.effort)
  ) {
    set.effort = body.effort;
  }
  if (typeof body.dreaming === "boolean") set.dreaming = body.dreaming;
  if (
    typeof body.dreamSchedule === "string" &&
    ["daily", "weekly", "manual"].includes(body.dreamSchedule)
  ) {
    set.dreamSchedule = body.dreamSchedule;
  }
  if (typeof body.learnedInstructions === "string") {
    set.learnedInstructions = body.learnedInstructions.slice(0, 2000);
  }

  let promoteChief = false;
  const db = await getDb();
  if (Array.isArray(body.tags)) {
    // Only the Chief of Staff tag exists today; unknown tags are dropped.
    const tags = body.tags
      .filter((tag): tag is string => typeof tag === "string")
      .map((tag) => tag.trim().toLowerCase())
      .filter((tag) => tag === CHIEF_OF_STAFF_TAG);
    const isChief = tags.includes(CHIEF_OF_STAFF_TAG);
    if (isChief) {
      // One Chief of Staff at a time: setting it here clears it everywhere.
      const current = await db
        .collection<AgentDoc>("agents")
        .findOne({ tags: CHIEF_OF_STAFF_TAG });
      if (current && !current._id.equals(objectId)) {
        promoteChief = true;
      }
    }
    set.tags = tags;
  }
  if (body.container !== undefined && body.container !== null) {
    const container = body.container as {
      enabled?: unknown;
      image?: unknown;
    };
    const image =
      typeof container.image === "string" && container.image.trim()
        ? container.image.trim().slice(0, 120)
        : DEFAULT_CONTAINER_IMAGE;
    if (/\s/.test(image)) {
      return Response.json(
        { error: "Container images cannot contain spaces" },
        { status: 400 },
      );
    }
    set.container = {
      enabled: container.enabled === true,
      image,
    };
  }
  if (Array.isArray(body.skillIds)) {
    const skillIds = body.skillIds
      .filter((id): id is string => typeof id === "string")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 40);
    set.skillIds = [...new Set(skillIds)];
  }
  if (body.lifetime !== undefined && body.lifetime !== null) {
    const lifetime = body.lifetime as {
      enabled?: unknown;
      intervalMinutes?: unknown;
      brief?: unknown;
    };
    const enabled = lifetime.enabled === true;
    const intervalMinutes = Math.min(
      1440,
      Math.max(15, Math.floor(Number(lifetime.intervalMinutes) || 60)),
    );
    const brief =
      typeof lifetime.brief === "string"
        ? lifetime.brief.trim().slice(0, 4000)
        : "";
    const previous = await findAgent(id);
    const wasEnabled = Boolean(previous?.lifetime?.enabled);
    set.lifetime = { enabled, intervalMinutes, brief };
    if (enabled) {
      // Start from now when turning the shift on or changing its rhythm;
      // otherwise keep the existing next check-in.
      if (!wasEnabled || previous?.lifetime?.intervalMinutes !== intervalMinutes) {
        set.lifetimeNextAt = defaultLifetimeNext(intervalMinutes);
      }
      if (!wasEnabled) set.lifetimeFailures = 0;
    } else {
      set.lifetimeNextAt = new Date();
    }
  }

  let clearFolder = false;
  if (typeof body.folderId === "string" && body.folderId.trim()) {
    const folderObjectId = asObjectId(body.folderId.trim());
    if (!folderObjectId) {
      return Response.json({ error: "Invalid folder id" }, { status: 400 });
    }
    const folder = await db
      .collection("agentFolders")
      .findOne({ _id: folderObjectId }, { projection: { _id: 1 } });
    if (!folder) {
      return Response.json({ error: "Folder not found" }, { status: 404 });
    }
    set.folderId = folderObjectId;
  } else if (body.folderId === null || body.folderId === "") {
    clearFolder = true;
  }

  const result = await db
    .collection<AgentDoc>("agents")
    .findOneAndUpdate(
      { _id: objectId },
      {
        $set: set,
        ...(clearFolder ? { $unset: { folderId: "" } } : {}),
      },
      { returnDocument: "after" },
    );
  if (!result) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  if (promoteChief) {
    // The tag moved: clear it from every other agent.
    await db.collection<AgentDoc>("agents").updateMany(
      { _id: { $ne: objectId } },
      { $pull: { tags: CHIEF_OF_STAFF_TAG } },
    );
  }
  return Response.json({ agent: agentRecord(result) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const objectId = asObjectId(id);
  if (!objectId) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }

  const db = await getDb();
  const agent = await db.collection<AgentDoc>("agents").findOne({ _id: objectId });
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }

  await db.collection<AgentDoc>("agents").deleteOne({ _id: objectId });

  // Channels keep their history, but a deleted agent leaves the room.
  await db.collection<ChannelDoc>("channels").updateMany(
    { agentIds: id },
    { $pull: { agentIds: id }, $set: { updatedAt: new Date() } },
  );

  // Schedules cannot outlive their assignee. Pause instead of deleting so the
  // user can reassign the work and keep its run history.
  await db.collection<WorkflowDoc>("workflows").updateMany(
    {
      $or: [{ agentId: objectId }, { createdByAgentId: objectId }],
    },
    {
      $set: {
        enabled: false,
        updatedAt: new Date(),
        lastError: "The assigned agent was deleted.",
      },
    },
  );

  // The agent's own skills and workstation go with it.
  const skills = await listAgentSkills(id).catch(() => []);
  await Promise.allSettled(skills.map((skill) => deleteAppSkill(skill.id)));
  await stopContainer(workstationKey(id)).catch(() => false);

  let promotedId: string | null = null;
  if (agent.featured) {
    const next = await db
      .collection<AgentDoc>("agents")
      .findOne({}, { sort: { order: 1 } });
    if (next) {
      await db
        .collection<AgentDoc>("agents")
        .updateOne({ _id: next._id }, { $set: { featured: true } });
      promotedId = next._id.toString();
    }
  }

  return Response.json({ ok: true, promotedId });
}
