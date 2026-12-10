import { apiRequest } from "@/lib/api";

import type { AppNotification } from "@/lib/types";

export type { AppNotification, NotificationTone } from "@/lib/types";

export function fetchNotifications() {
  return apiRequest<{ notifications: AppNotification[]; unread: number }>(
    "/api/notifications",
  );
}

export function markAllNotificationsRead() {
  return apiRequest<{ notifications: AppNotification[]; unread: number }>(
    "/api/notifications",
    {
      method: "PATCH",
      body: JSON.stringify({ all: true }),
    },
  );
}

export function markNotificationRead(id: string) {
  return apiRequest<{ notifications: AppNotification[]; unread: number }>(
    "/api/notifications",
    {
      method: "PATCH",
      body: JSON.stringify({ id }),
    },
  );
}
