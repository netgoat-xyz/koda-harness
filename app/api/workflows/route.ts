import { ensureAutonomyScheduler } from "@/lib/autonomy-scheduler";
import {
  createWorkflow,
  listWorkflows,
  type WorkflowInput,
} from "@/lib/workflows-server";

export async function GET() {
  ensureAutonomyScheduler();
  return Response.json(
    { workflows: await listWorkflows() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  ensureAutonomyScheduler();
  const body = (await request.json().catch(() => ({}))) as WorkflowInput;
  try {
    const workflow = await createWorkflow(body);
    return Response.json({ workflow }, { status: 201 });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not create the workflow." },
      { status: 400 },
    );
  }
}
