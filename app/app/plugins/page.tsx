"use client";

import { Plug, RefreshCw, Sparkles, Store, Zap } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { McpPanel } from "@/components/plugins/mcp-panel";
import { SkillsPanel } from "@/components/plugins/skills-panel";
import { StatusDot } from "@/components/plugins/plugin-icon";
import {
  useMcpData,
  useSkillData,
} from "@/components/plugins/use-plugin-data";
import { Button } from "@/components/ui/button";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@/components/ui/progress";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { PageShell } from "@/components/page-shell";
import { cn } from "@/lib/utils";

type PluginTab = "skills" | "servers";

function Count({ value }: { value: number }) {
  return (
    <span className="ms-1.5 rounded-full bg-muted-foreground/12 px-1.5 py-px text-[9.5px] font-semibold tabular-nums">
      {value}
    </span>
  );
}

/** A four-tile mark: the four kinds of extension that live on this page. */
function ExtensionMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-11 shrink-0 grid-cols-2 gap-1 rounded-xl border border-border/60 bg-card p-2.5 shadow-sm/5",
        className,
      )}
    >
      <span className="rounded-[3px] bg-blue-500/75" />
      <span className="rounded-[3px] bg-emerald-500/75" />
      <span className="rounded-[3px] bg-amber-500/75" />
      <span className="rounded-[3px] bg-violet-500/75" />
    </span>
  );
}

function Readout({
  icon: Icon,
  label,
  value,
  detail,
  children,
}: {
  icon: typeof Sparkles;
  label: string;
  value: ReactNode;
  detail: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-1.5">
        <Icon aria-hidden="true" className="size-3.5 text-muted-foreground/60" />
        <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground/60">
          {label}
        </p>
      </div>
      <p className="mt-1.5 text-xl font-semibold leading-none tracking-tight tabular-nums">
        {value}
      </p>
      {children}
      <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground/70">
        {detail}
      </p>
    </div>
  );
}

export default function PluginsPage() {
  const skills = useSkillData();
  const mcp = useMcpData();
  const [tab, setTab] = useState<PluginTab>("skills");

  const skillCount = skills.payload?.skills.length ?? 0;
  const enabledSkills =
    skills.payload?.skills.filter((skill) => skill.enabled).length ?? 0;
  const skillPct = skillCount
    ? Math.round((enabledSkills / skillCount) * 100)
    : 0;

  const serverCount = mcp.servers.length;
  const connectedServers = mcp.servers.filter(
    (server) => server.lastStatus === "connected",
  ).length;
  const failingServers = mcp.servers.filter(
    (server) => server.lastStatus === "error",
  ).length;

  const healthTone =
    serverCount === 0
      ? "idle"
      : failingServers > 0
        ? "error"
        : connectedServers === serverCount
          ? "success"
          : connectedServers > 0
            ? "info"
            : "idle";
  const healthLabel =
    serverCount === 0
      ? "none added yet"
      : failingServers > 0
        ? `${failingServers} failing`
        : connectedServers === serverCount
          ? "all connected"
          : connectedServers > 0
            ? "partially connected"
            : "not tested yet";

  const refreshing = skills.refreshing || mcp.refreshing;

  return (
    <PageShell className="max-w-4xl">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-start gap-4">
          <ExtensionMark className="mt-1" />
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">
              Workspace extensions
            </p>
            <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              Plugins
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Skills teach agents how to work. MCP servers add live tools to
              chats and agents. Connect both here and they show up where they
              are needed.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            render={<Link href="/app/marketplace" />}
            size="sm"
            variant="default"
          >
            <Store aria-hidden="true" />
            Marketplace
          </Button>
          <Button
            disabled={refreshing}
            onClick={() => {
              void skills.load(true);
              void mcp.load(true);
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            <RefreshCw
              aria-hidden="true"
              className={refreshing ? "animate-spin" : undefined}
            />
            {refreshing ? "Refreshing…" : "Refresh all"}
          </Button>
        </div>
      </header>

      <div className="mt-6 grid grid-cols-1 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card/40 sm:grid-cols-[1.4fr_1fr_1fr] sm:divide-x sm:divide-y-0">
        <Readout
          detail={`of ${skillCount} installed`}
          icon={Sparkles}
          label="Skills enabled"
          value={skills.payload ? enabledSkills : "—"}
        >
          <Progress
            aria-label="Share of skills enabled"
            className="mt-2.5"
            value={skillPct}
          >
            <ProgressTrack className="h-1">
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Readout>
        <Readout
          detail={
            <span className="inline-flex items-center gap-1.5">
              <StatusDot tone={healthTone} />
              {healthLabel}
            </span>
          }
          icon={Plug}
          label="Servers connected"
          value={mcp.loading && !serverCount ? "—" : connectedServers}
        />
        <Readout
          detail="across connected servers"
          icon={Zap}
          label="Tools discovered"
          value={mcp.toolCount}
        />
      </div>

      <Tabs
        className="mt-7"
        onValueChange={(value) => setTab(value as PluginTab)}
        value={tab}
      >
        <TabsList>
          <TabsTab value="skills">
            <Sparkles aria-hidden="true" />
            Skills
            <Count value={skillCount} />
          </TabsTab>
          <TabsTab value="servers">
            <Plug aria-hidden="true" />
            MCP servers
            <Count value={serverCount} />
          </TabsTab>
        </TabsList>
        <TabsPanel className="mt-4" keepMounted value="skills">
          <SkillsPanel data={skills} />
        </TabsPanel>
        <TabsPanel className="mt-4" keepMounted value="servers">
          <McpPanel data={mcp} />
        </TabsPanel>
      </Tabs>
    </PageShell>
  );
}
