import { ensureSeed, getDb } from "@/lib/db";
import {
  asObjectId,
  notificationRecord,
  type NotificationDoc,
} from "@/lib/data";


async function listNotifications() {
  const db = await getDb();
  const docs = await db
    .collection<NotificationDoc>("notifications")
    .find()
    .sort({ createdAt: -1 })
    .toArray();
  const notifications = docs.map(notificationRecord);
  return {
    notifications,
    unread: notifications.filter((item) => !item.read).length,
  };
}

export async function GET() {
  await ensureSeed();
  return Response.json(await listNotifications(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PATCH(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    all?: boolean;
  };
  if (!body.all && !body.id) {
    return Response.json({ error: "id or all is required" }, { status: 400 });
  }

  const db = await getDb();
  if (body.all) {
    await db
      .collection<NotificationDoc>("notifications")
      .updateMany({ read: false }, { $set: { read: true } });
  } else {
    const objectId = asObjectId(body.id ?? "");
    if (!objectId) {
      return Response.json({ error: "Invalid notification id" }, { status: 400 });
    }
    await db
      .collection<NotificationDoc>("notifications")
      .updateOne({ _id: objectId }, { $set: { read: true } });
  }

  return Response.json(await listNotifications());
}
