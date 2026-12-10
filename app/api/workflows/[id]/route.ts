import {
  deleteWorkflow,
  getWorkflow,
  updateWorkflow,
  type WorkflowInput,
} from "@/lib/workflows-server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const workflow = await getWorkflow(id);
  if (!workflow) {
    return Response.json({ error: "Workflow not found" }, { status: 404 });
  }
  return Response.json({ workflow });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as WorkflowInput;
  try {
    const workflow = await updateWorkflow(id, body);
    if (!workflow) {
      return Response.json({ error: "Workflow not found" }, { status: 404 });
    }
    return Response.json({ workflow });
  } catch (cause) {
    return Response.json(
      { error: cause instanceof Error ? cause.message : "Could not update the workflow." },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const deleted = await deleteWorkflow(id);
  if (!deleted) {
    return Response.json({ error: "Workflow not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
