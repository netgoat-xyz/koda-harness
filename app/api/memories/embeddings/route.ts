import { reindexMemoryEmbeddings } from "@/lib/memories-server";

export async function POST() {
  const result = await reindexMemoryEmbeddings();
  if (result.error) {
    return Response.json({ error: result.error, ...result }, { status: 400 });
  }
  return Response.json(result);
}
