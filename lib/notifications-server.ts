import { getDb } from "@/lib/db";
import type { NotificationTone } from "@/lib/types";

export async function addNotification(input: {
  title: string;
  body: string;
  tone?: NotificationTone;
}) {
  try {
    const db = await getDb();
    await db.collection("notifications").insertOne({
      title: input.title,
      body: input.body,
      time: "Just now",
      tone: input.tone ?? "info",
      read: false,
      createdAt: new Date(),
    });
  } catch {
    // Notifications are best-effort; the primary write should still succeed.
  }
}
