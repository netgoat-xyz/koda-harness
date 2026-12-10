"use client";

import { ArrowUpRight, RefreshCw, Server } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/page-shell";
import { SECTION_DATA, type SectionKey } from "@/lib/sections";

type Health = {
  ok: boolean;
  storage?: string;
  counts?: { chats: number; memories: number; notifications: number };
  checkedAt?: string;
  error?: string;
};

export function SectionScreen({ section }: { section: SectionKey }) {
  const data = SECTION_DATA[section];
  const [health, setHealth] = useState<Health | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthAttempt, setHealthAttempt] = useState(0);

  useEffect(() => {
    if (section !== "status") return;
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json())
      .then((result: Health) => {
        if (!cancelled) setHealth(result);
      })
      .catch(() => {
        if (!cancelled) setHealth({ ok: false, error: "Could not reach the API" });
      })
      .finally(() => {
        if (!cancelled) setHealthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section, healthAttempt]);

  return (
    <PageShell>
      <PageHeader
        actions={
          section === "status" ? (
            <Button
              disabled={healthLoading}
              onClick={() => {
                setHealthLoading(true);
                setHealthAttempt((value) => value + 1);
              }}
              size="sm"
              variant="outline"
            >
              <RefreshCw
                aria-hidden="true"
                className={healthLoading ? "animate-spin" : undefined}
              />
              Refresh
            </Button>
          ) : undefined
        }
        description={data.description}
        icon={data.icon}
        title={data.title}
      />

      {section === "status" && (
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-card px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Workspace storage</span>
              <Badge
                size="sm"
                variant={healthLoading ? "secondary" : health?.ok ? "success" : "error"}
              >
                {healthLoading ? "Checking…" : health?.ok ? "Connected" : "Offline"}
              </Badge>
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground">
              {health?.ok
                ? "Storage is reachable. Chats, memories, and notifications are available."
                : health?.error ?? "Waiting for the storage health check."}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Server className="size-4 text-muted-foreground" aria-hidden="true" />
              Workspace records
            </div>
            {health?.counts ? (
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {Object.entries(health.counts).map(([key, value]) => (
                  <div key={key}>
                    <dt className="text-[11px] capitalize text-muted-foreground">
                      {key}
                    </dt>
                    <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-[13px] text-muted-foreground">
                Counts appear when workspace storage is reachable.
              </p>
            )}
          </div>
        </div>
      )}

      {data.cards.length > 0 && (
        <ul className="mt-6 grid gap-2">
          {data.cards.map((card) => {
            const content = (
              <>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{card.title}</span>
                    {card.meta && (
                      <Badge size="sm" variant="secondary">
                        {card.meta}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    {card.body}
                  </p>
                </div>
                {card.href && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-info-foreground">
                    {card.linkLabel ?? "Open"}
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </span>
                )}
              </>
            );

            const className =
              "flex w-full flex-col gap-3 rounded-xl border border-border bg-card px-4 py-4 text-left transition-colors hover:bg-accent/40 sm:flex-row sm:items-center sm:justify-between";

            return (
              <li key={card.title}>
                {card.href ? (
                  card.href.startsWith("/api/") ? (
                    <a
                      className={className}
                      href={card.href}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {content}
                    </a>
                  ) : (
                    <Link className={className} href={card.href}>
                      {content}
                    </Link>
                  )
                ) : (
                  <div className={className}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}
