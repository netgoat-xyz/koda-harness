import { asObjectId } from "@/lib/data";
import { runDream } from "@/lib/dreaming";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!asObjectId(id)) {
    return Response.json({ error: "Invalid agent id" }, { status: 400 });
  }
  const result = await runDream(id, { force: true });
  if (!result.ok) {
    return Response.json(result, { status: 400 });
  }
  return Response.json(result);
}
