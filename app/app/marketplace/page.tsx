"use client";

import {
  ArrowUpRight,
  Bot,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MarketplaceAgentCard,
  MarketplaceMcpCard,
} from "@/components/marketplace/catalog-card";
import { MarketplaceDialog } from "@/components/marketplace/marketplace-dialog";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { toastManager } from "@/components/ui/toast";
import { fetchAgents } from "@/lib/agents";
import { apiRequest } from "@/lib/api";
import {
  fetchMarketplace,
  installMarketplaceItem,
} from "@/lib/marketplace/client";
import type {
  MarketplaceAgentSummary,
  MarketplaceIndex,
  MarketplaceItemType,
  MarketplaceMcpSummary,
} from "@/lib/marketplace/types";
import type { McpServer } from "@/lib/types";

type CatalogTab = "agents" | "mcp";

type Detail = {
  type: MarketplaceItemType;
  item: MarketplaceAgentSummary | MarketplaceMcpSummary;
};

function Count({ value }: { value: number }) {
  return (
    <span className="ms-1.5 rounded-full bg-muted-foreground/12 px-1.5 py-px text-[9.5px] font-semibold tabular-nums">
      {value}
    </span>
  );
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 sm:block sm:py-3.5">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground/60">
        {label}
      </p>
      <p className="text-xl font-semibold leading-none tracking-tight tabular-nums sm:mt-1">
        {value}
      </p>
      <p className="hidden truncate text-[10.5px] text-muted-foreground/70 sm:mt-1.5 sm:block">
        {detail}
      </p>
    </div>
  );
}

export default function MarketplacePage() {
  const [index, setIndex] = useState<MarketplaceIndex | null>(null);
  const [installedAgents, setInstalledAgents] = useState<Set<string>>(new Set());
  const [installedMcps, setInstalledMcps] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<CatalogTab>("agents");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [detail, setDetail] = useState<Detail | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    try {
      const [market, agentsData, mcpData] = await Promise.all([
        fetchMarketplace(),
        fetchAgents(),
        apiRequest<{ servers: McpServer[] }>("/api/mcp"),
      ]);
      setIndex(market);
      setInstalledAgents(
        new Set(agentsData.agents.map((agent) => agent.name.toLowerCase())),
      );
      setInstalledMcps(
        new Set(mcpData.servers.map((server) => server.name.toLowerCase())),
      );
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load the marketplace.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // The state updates happen after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const agents = useMemo(() => index?.agents ?? [], [index]);
  const mcpServers = useMemo(() => index?.mcpServers ?? [], [index]);

  const items = tab === "agents" ? agents : mcpServers;
  const categories = useMemo(() => {
    const values = new Set<string>();
    for (const item of items) {
      if (item.category) values.add(item.category);
    }
    return [...values].sort((left, right) => left.localeCompare(right));
  }, [items]);

  const categoryOptions = useMemo(
    () => [
      { label: tab === "agents" ? "All roles" : "All categories", value: "all" },
      ...categories.map((value) => ({ label: value, value })),
    ],
    [categories, tab],
  );

  const needle = query.trim().toLowerCase();
  const filteredAgents = agents.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!needle) return true;
    return [item.name, item.role, item.tagline, item.description, ...(item.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
  const filteredMcps = mcpServers.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!needle) return true;
    return [item.name, item.category, item.tagline, item.description, ...(item.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
  const mcpGroups = (() => {
    const groups = new Map<string, MarketplaceMcpSummary[]>();
    for (const item of filteredMcps) {
      const key = item.category ?? "Other";
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].sort(([left], [right]) =>
      left.localeCompare(right),
    );
  })();

  function changeTab(next: string) {
    setTab(next as CatalogTab);
    setCategory("all");
  }

  function openAgent(item: MarketplaceAgentSummary) {
    setDetail({ type: "agent", item });
  }

  function openMcp(item: MarketplaceMcpSummary) {
    setDetail({ type: "mcp", item });
  }

  function openRecommendedMcp(id: string) {
    const item = mcpServers.find((server) => server.id === id);
    if (!item) return;
    setTab("mcp");
    setDetail({ type: "mcp", item });
  }

  async function install(setup?: Record<string, string>) {
    if (!detail) return;
    try {
      const result = await installMarketplaceItem({
        type: detail.type,
        path: detail.item.path,
        setup,
      });
      if (detail.type === "agent") {
        setInstalledAgents((current) =>
          new Set(current).add(result.name.toLowerCase()),
        );
        toastManager.add({
          title: `${result.name} joined the crew`,
          description: "Open Agents to start a conversation.",
          type: "success",
        });
      } else {
        setInstalledMcps((current) =>
          new Set(current).add(result.name.toLowerCase()),
        );
        toastManager.add({
          title: `${result.name} installed`,
          description:
            "Open Plugins → MCP servers and connect it to finish setup.",
          type: "success",
        });
      }
      setDetail(null);
    } catch (cause) {
      throw cause;
    }
  }

  const featuredCount = [...agents, ...mcpServers].filter(
    (item) => item.featured,
  ).length;

  return (
    <PageShell className="max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Marketplace
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Premade agents and MCP servers for Koda. Pulled from the community
            repository, installed in one click, and ready to work.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            loading={refreshing}
            onClick={() => void load(true)}
            size="sm"
            type="button"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
          <Button
            render={
              <a
                href="https://github.com/netgoat-xyz/koda-harness-marketplace"
                rel="noreferrer"
                target="_blank"
              />
            }
            size="sm"
            variant="outline"
          >
            GitHub
            <ArrowUpRight aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="mt-6 grid grid-cols-1 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card/40 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat detail="ready to hire" label="Agents" value={agents.length} />
        <Stat detail="one-click tools" label="MCP" value={mcpServers.length} />
        <Stat
          detail="community picks"
          label="Featured"
          value={featuredCount}
        />
      </div>

      {error ? (
        <p
          className="mt-5 rounded-xl border border-destructive/24 bg-destructive/8 px-3.5 py-2.5 text-[12px] text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <Tabs className="mt-7" onValueChange={changeTab} value={tab}>
        <TabsList className="w-full sm:w-fit">
          <TabsTab className="flex-1 sm:flex-none" value="agents">
            <Bot aria-hidden="true" />
            Agents
            <Count value={agents.length} />
          </TabsTab>
          <TabsTab className="flex-1 sm:flex-none" value="mcp">
            <Plug aria-hidden="true" />
            MCP servers
            <Count value={mcpServers.length} />
          </TabsTab>
        </TabsList>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label className="relative block min-w-44 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-3.5 text-muted-foreground"
            />
            <Input
              aria-label="Search the marketplace"
              className="ps-8 text-[12.5px]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                tab === "agents" ? "Search agents" : "Search MCP servers"
              }
              size="sm"
              value={query}
            />
          </label>
          <div className="w-36 shrink-0">
            <Select
              items={categoryOptions}
              onValueChange={(next) => {
                const value = (next as { value?: string } | null)?.value;
                if (value) setCategory(value);
              }}
              value={
                categoryOptions.find((option) => option.value === category) ??
                categoryOptions[0]
              }
            >
              <SelectTrigger aria-label="Filter by category" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {categoryOptions.map((option) => (
                  <SelectItem key={option.value} value={option}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <span className="ms-auto font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/60">
            {tab === "agents"
              ? `${filteredAgents.length}/${agents.length} agents`
              : `${filteredMcps.length}/${mcpServers.length} servers`}
          </span>
        </div>

        <TabsPanel className="mt-4" value="agents">
          {loading && !index ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((item) => (
                <Skeleton className="h-52 rounded-2xl" key={item} />
              ))}
            </div>
          ) : filteredAgents.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {filteredAgents.map((item) => (
                <MarketplaceAgentCard
                  installed={installedAgents.has(item.name.toLowerCase())}
                  item={item}
                  key={item.id}
                  onOpen={() => openAgent(item)}
                />
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed px-6 py-14 text-center">
              <p className="text-[14px] font-medium">No agents match</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Try another search or role.
              </p>
            </div>
          )}
        </TabsPanel>

        <TabsPanel className="mt-4" value="mcp">
          {loading && !index ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((item) => (
                <Skeleton className="h-52 rounded-2xl" key={item} />
              ))}
            </div>
          ) : filteredMcps.length ? (
            <div className="flex flex-col gap-7">
              {mcpGroups.map(([group, items]) => (
                <section key={group}>
                  <div className="mb-2 flex items-baseline gap-2">
                    <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/70">
                      {group}
                    </h2>
                    <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/50">
                      {items.length}
                    </span>
                  </div>
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {items.map((item) => (
                      <MarketplaceMcpCard
                        installed={installedMcps.has(item.name.toLowerCase())}
                        item={item}
                        key={item.id}
                        onOpen={() => openMcp(item)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed px-6 py-14 text-center">
              <p className="text-[14px] font-medium">No servers match</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Try another search or category.
              </p>
            </div>
          )}
        </TabsPanel>
      </Tabs>

      <p className="mt-8 flex items-start gap-2 text-[10.5px] leading-relaxed text-muted-foreground/60">
        <Sparkles aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        The catalog lives at github.com/netgoat-xyz/koda-harness-marketplace.
        Installed agents appear in Agents; installed servers are managed in
        Plugins → MCP servers. OAuth servers finish sign-in on first connect.
      </p>

      <MarketplaceDialog
        installed={
          detail?.type === "agent"
            ? installedAgents.has(detail.item.name.toLowerCase())
            : detail
              ? installedMcps.has(detail.item.name.toLowerCase())
              : false
        }
        item={detail?.item ?? null}
        key={detail ? `${detail.type}:${detail.item.id}` : "closed"}
        onClose={() => setDetail(null)}
        onInstall={(setup) => install(setup)}
        onOpenMcp={openRecommendedMcp}
        type={detail?.type ?? "agent"}
      />
    </PageShell>
  );
}
