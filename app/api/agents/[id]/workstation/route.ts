import { getDb } from "@/lib/db";
import { asObjectId, type AgentDoc } from "@/lib/data";
import {
  containerStatus,
  ensureContainer,
  stopContainer,
  workstationKey,
} from "@/lib/containers/server";

/**
 * Agent workstation lifecycle: status, start (create on demand), and stop.
 * The agent itself starts the container implicitly the first time it runs
 * code; this route is for the settings UI.
 */

async function findAgent(id: string) {
  const objectId = asObjectId(id);
  if (!objectId) return null;
  const db = await getDb();
  const agent = await db
    .collection<AgentDoc>("agents")
    .findOne({ _id: objectId });
  return agent ?? null;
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
  const enabled = agent.container?.enabled === true;
  const status = await containerStatus({
    key: workstationKey(id),
    image: agent.container?.image,
    persistent: true,
  });
  return Response.json({
    status: {
      ...status,
      enabled,
      image: agent.container?.image ?? status.image,
    },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const agent = await findAgent(id);
  if (!agent) {
    return Response.json({ error: "Agent not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
  };
  const action = body.action === "stop" ? "stop" : "start";

  try {
    if (action === "stop") {
      const ok = await stopContainer(workstationKey(id));
      return Response.json({
        status: {
          key: workstationKey(id),
          running: !ok,
          persistent: true,
          enabled: agent.container?.enabled === true,
          image: agent.container?.image ?? "",
        },
      });
    }
    const entry = await ensureContainer({
      key: workstationKey(id),
      image: agent.container?.image,
      persistent: true,
    });
    return Response.json({
      status: {
        key: entry.key,
        driver: entry.driver,
        image: entry.image,
        persistent: true,
        running: true,
        enabled: agent.container?.enabled === true,
      },
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error
            ? cause.message
            : "The workstation could not be reached.",
      },
      { status: 502 },
    );
  }
}
