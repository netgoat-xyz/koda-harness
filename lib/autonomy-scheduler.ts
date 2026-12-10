import { runLifetimeTick, runWorkflow, dueLifetimeAgents } from "@/lib/autonomy";
import { claimDueWorkflows } from "@/lib/workflows-server";
import { dueMemoryRefreshAgents, runMemoryRefresh } from "@/lib/memory-refresh";

/**
 * The autonomy clock. One in-process ticker per server instance checks for due
 * workflows and lifetime check-ins. Database claims make double-runs safe if
 * more than one instance is alive; the ticker itself is process-local.
 *
 * Next.js has no built-in cron, so the ticker starts from `instrumentation.ts`
 * and also lazily from the workflows API. Work stays best-effort: a failed
 * tick never takes down the app.
 */

const TICK_MS = 60_000;
const FIRST_TICK_MS = 12_000;

type AutonomyGlobal = {
  timer?: ReturnType<typeof setInterval>;
  kickoff?: ReturnType<typeof setTimeout>;
  ticking?: boolean;
};

const globalForAutonomy = globalThis as typeof globalThis & {
  kodaAutonomy?: AutonomyGlobal;
};

function state() {
  globalForAutonomy.kodaAutonomy ??= {};
  return globalForAutonomy.kodaAutonomy;
}

export async function tickAutonomy() {
  const current = state();
  if (current.ticking) return;
  current.ticking = true;
  const now = new Date();
  try {
    const workflows = await claimDueWorkflows(now, 3).catch((cause) => {
      console.error("Autonomy: could not claim workflows", cause);
      return [];
    });
    const agents = await dueLifetimeAgents(now, 2).catch((cause) => {
      console.error("Autonomy: could not list lifetime agents", cause);
      return [];
    });
    // One memory refresh per tick keeps background work bounded.
    const memoryAgents = await dueMemoryRefreshAgents(now, 1).catch((cause) => {
      console.error("Autonomy: could not list due memories", cause);
      return [];
    });

    await Promise.allSettled([
      ...workflows.map((workflow) =>
        runWorkflow(workflow).catch((cause) => {
          console.error("Autonomy: workflow failed", cause);
        }),
      ),
      ...agents.map((agent) =>
        runLifetimeTick(agent._id.toString()).catch((cause) => {
          console.error("Autonomy: lifetime tick failed", cause);
        }),
      ),
      ...memoryAgents.map((agent) =>
        runMemoryRefresh(agent._id.toString()).catch((cause) => {
          console.error("Autonomy: memory refresh failed", cause);
        }),
      ),
    ]);
  } finally {
    current.ticking = false;
  }
}

export function ensureAutonomyScheduler() {
  if (process.env.KODA_DISABLE_AUTONOMY === "1") return;
  const current = state();
  if (current.timer) return;

  current.timer = setInterval(() => {
    void tickAutonomy();
  }, TICK_MS);
  // Do not keep short-lived processes (build, scripts) alive.
  current.timer.unref?.();

  current.kickoff = setTimeout(() => {
    void tickAutonomy();
  }, FIRST_TICK_MS);
  current.kickoff.unref?.();
}
