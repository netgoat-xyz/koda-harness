import { ensureSeed, getDb } from "@/lib/db";


export async function GET() {
  try {
    await ensureSeed();
    const db = await getDb();
    await db.command({ ping: 1 });
    const [chats, memories, notifications] = await Promise.all([
      db.collection("chats").countDocuments(),
      db.collection("memories").countDocuments(),
      db.collection("notifications").countDocuments(),
    ]);
    return Response.json({
      ok: true,
      storage: "available",
      counts: { chats, memories, notifications },
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Database unavailable",
      },
      { status: 503 },
    );
  }
}
