"use client";

import { CheckCheck, CircleAlert, CircleCheck, Inbox, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/page-shell";
import { cn } from "@/lib/utils";
import { announce, NOTIFICATIONS_UPDATED } from "@/lib/app-events";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
  type NotificationTone,
} from "@/lib/notifications";

const TONE_ICON = {
  info: Info,
  success: CircleCheck,
  warning: CircleAlert,
} satisfies Record<NotificationTone, typeof Info>;

const TONE_CLASS: Record<NotificationTone, string> = {
  info: "bg-info/10 text-info-foreground",
  success: "bg-success/10 text-success-foreground",
  warning: "bg-warning/10 text-warning-foreground",
};

export default function InboxPage() {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const unread = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    let cancelled = false;
    fetchNotifications()
      .then((data) => {
        if (!cancelled) setNotifications(data.notifications);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not load inbox");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Let the unread state land for a beat before marking the inbox as seen.
  useEffect(() => {
    if (loading || unread === 0) return;
    const timer = window.setTimeout(() => {
      markAllNotificationsRead()
        .then((data) => {
          setNotifications(data.notifications);
          announce(NOTIFICATIONS_UPDATED);
        })
        .catch(() => {
          // Keep the unread state if the write fails.
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [loading, unread]);

  async function markAll() {
    setBusy(true);
    setError("");
    try {
      const data = await markAllNotificationsRead();
      setNotifications(data.notifications);
      announce(NOTIFICATIONS_UPDATED);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update inbox");
    } finally {
      setBusy(false);
    }
  }

  async function markOne(id: string) {
    try {
      const data = await markNotificationRead(id);
      setNotifications(data.notifications);
      announce(NOTIFICATIONS_UPDATED);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update notification");
    }
  }

  return (
    <PageShell>
      <PageHeader
        actions={
          <Button
            disabled={busy || unread === 0}
            onClick={markAll}
            size="sm"
            variant="outline"
          >
            <CheckCheck aria-hidden="true" />
            {busy ? "Saving…" : "Mark all read"}
          </Button>
        }
        badge={
          <Badge variant={unread ? "info" : "secondary"} size="sm">
            {loading ? "Loading" : unread ? `${unread} unread` : "All caught up"}
          </Badge>
        }
        description="Runs, memories, and workspace updates that need your attention."
        icon={Inbox}
        title="Inbox"
      />

      {error && (
        <p className="mt-4 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[13px] text-destructive-foreground">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 flex flex-col gap-2" aria-label="Loading notifications">
          {[0, 1, 2].map((item) => (
            <div
              className="h-24 animate-pulse rounded-xl border border-border bg-card/60"
              key={item}
            />
          ))}
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-2" aria-label="Notifications">
          {notifications.map((notification) => {
            const Icon = TONE_ICON[notification.tone];
            return (
              <li key={notification.id}>
                <button
                  className={cn(
                    "group flex w-full items-start gap-3 rounded-xl border px-4 py-4 text-left transition-colors",
                    notification.read
                      ? "border-border bg-card/60 hover:bg-accent/40"
                      : "border-border bg-card shadow-sm/5 hover:bg-accent/40",
                  )}
                  onClick={() => markOne(notification.id)}
                  type="button"
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg",
                      TONE_CLASS[notification.tone],
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span
                        className={cn(
                          "min-w-0 text-sm",
                          notification.read
                            ? "font-medium text-muted-foreground"
                            : "font-semibold text-foreground",
                        )}
                      >
                        {notification.title}
                      </span>
                      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                        {notification.time}
                      </span>
                    </span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                      {notification.body}
                    </span>
                  </span>
                  {!notification.read && (
                    <span
                      aria-label="Unread"
                      className="mt-2 size-2 shrink-0 rounded-full bg-info"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && notifications.length === 0 && (
        <p className="mt-10 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          No notifications yet.
        </p>
      )}
    </PageShell>
  );
}
