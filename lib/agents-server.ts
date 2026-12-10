import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { AGENT_COLORS, AGENT_SHAPES } from "@/lib/agent-style";
import { agentRecord, type AgentDoc, type AgentFolderDoc } from "@/lib/data";
import type { Agent } from "@/lib/types";

const COLORS = AGENT_COLORS;
const SHAPES = AGENT_SHAPES;

export type CreateAgentInput = {
  role?: unknown;
  name?: unknown;
  message?: unknown;
  color?: unknown;
  shape?: unknown;
  folderId?: unknown;
  systemPrompt?: unknown;
  temperature?: unknown;
  effort?: unknown;
  toolsEnabled?: unknown;
  tags?: unknown;
};

/**
 * Creates a workspace agent. Shared by the public API and the Chief of Staff's
 * create_agent tool so both produce the same record shape.
 */
export async function createAgentRecord(
  input: CreateAgentInput,
): Promise<Agent> {
  const role = typeof input.role === "string" ? input.role.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!role || !name) throw new Error("Role and name are required");
  if (role.length > 80 || name.length > 80) {
    throw new Error("Agent roles and names are limited to 80 characters.");
  }

  const db = await getDb();
  const count = await db.collection("agents").countDocuments();
  const now = new Date();
  const greeting =
    (typeof input.message === "string" ? input.message.trim() : "") ||
    `Hi, I’m ${name}. What should I take off your plate first?`;
  const color =
    typeof input.color === "string" && /^#[0-9a-f]{6}$/i.test(input.color)
      ? input.color
      : COLORS[count % COLORS.length];
  const shape =
    typeof input.shape === "string" && SHAPES.includes(input.shape)
      ? input.shape
      : SHAPES[count % SHAPES.length];

  const systemPrompt =
    typeof input.systemPrompt === "string"
      ? input.systemPrompt.trim().slice(0, 20_000)
      : "";
  const temperature =
    typeof input.temperature === "number" &&
    Number.isFinite(input.temperature) &&
    input.temperature >= 0 &&
    input.temperature <= 2
      ? input.temperature
      : undefined;
  const effort =
    input.effort === "off" ||
    input.effort === "low" ||
    input.effort === "medium" ||
    input.effort === "high" ||
    input.effort === "max"
      ? input.effort
      : undefined;
  const tags = Array.isArray(input.tags)
    ? input.tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  let folderId: ObjectId | undefined;
  if (typeof input.folderId === "string" && ObjectId.isValid(input.folderId)) {
    const candidate = new ObjectId(input.folderId);
    const folder = await db
      .collection<AgentFolderDoc>("agentFolders")
      .findOne({ _id: candidate }, { projection: { _id: 1 } });
    if (folder) folderId = candidate;
  }

  const inserted = await db.collection("agents").insertOne({
    role,
    name,
    message: greeting.slice(0, 400),
    unread: false,
    featured: count === 0,
    color,
    shape,
    seed: `agent-${role}-${name}-${now.getTime()}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-"),
    order: count,
    ...(systemPrompt ? { systemPrompt } : {}),
    ...(typeof temperature === "number" ? { temperature } : {}),
    ...(effort ? { effort } : {}),
    ...(typeof input.toolsEnabled === "boolean"
      ? { toolsEnabled: input.toolsEnabled }
      : {}),
    ...(tags.length ? { tags } : {}),
    ...(folderId ? { folderId } : {}),
    messages: [
      {
        id: crypto.randomUUID(),
        role: "assistant" as const,
        text: greeting.slice(0, 2000),
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });

  const doc = (await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: inserted.insertedId })) as AgentDoc | null;
  if (!doc) throw new Error("The agent could not be created.");
  return agentRecord(doc);
}
