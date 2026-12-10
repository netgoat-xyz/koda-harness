/**
 * Runs once when a Next.js server instance boots. The autonomy scheduler lives
 * here so workflows and lifetime agents keep moving even when no one is in the
 * app, rather than only on request. Build workers are skipped.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { ensureAutonomyScheduler } = await import("@/lib/autonomy-scheduler");
  ensureAutonomyScheduler();
}
