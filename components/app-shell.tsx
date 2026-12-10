"use client";

import {
  type CSSProperties,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { AgentSidebar } from "@/components/agent-sidebar";
import { AppHeader } from "@/components/app-header";
import { IconRail, railIndexForPath } from "@/components/icon-rail";
import {
  ARTIFACTS_VIEW,
  INBOX_VIEW,
  MEMORIES_VIEW,
  NEW_CHAT_VIEW,
  NavSidebar,
  SETTINGS_VIEW,
  type ActiveView,
} from "@/components/nav-sidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  ARTIFACTS_PATH,
  CHAT_PATH,
  INBOX_PATH,
  MEMORIES_PATH,
  NEW_CHAT_PATH,
  SETTINGS_PATH,
} from "@/lib/chat-route";
import { SECTION_VIEWS } from "@/lib/sections";
import {
  AGENTS_CREATED,
  AGENTS_EMPTY,
  CHATS_UPDATED,
} from "@/lib/app-events";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

const AGENTS_VIEW = SECTION_VIEWS["/app/agents"];
const PROJECTS_VIEW = SECTION_VIEWS["/app/projects"];

const ROUTE_VIEWS: Record<string, ActiveView> = {
  ...SECTION_VIEWS,
  [ARTIFACTS_PATH]: ARTIFACTS_VIEW,
  [INBOX_PATH]: INBOX_VIEW,
  [MEMORIES_PATH]: MEMORIES_VIEW,
  [SETTINGS_PATH]: SETTINGS_VIEW,
};

const ROUTE_VIEW_IDS = new Set(
  Object.values(ROUTE_VIEWS).map((view) => view.id),
);
const UTILITY_VIEW_IDS = new Set([...ROUTE_VIEW_IDS, "help", "all-products"]);

/**
 * Reads the current pathname. Kept in its own Suspense boundary because URL
 * data suspends while a dynamic route (e.g. /app/chat/[id]) is prerendering.
 */
function RouteWatcher({ onChange }: { onChange: (pathname: string) => void }) {
  const pathname = usePathname();
  useLayoutEffect(() => onChange(pathname), [onChange, pathname]);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [active, setActive] = useState<ActiveView>(NEW_CHAT_VIEW);
  const [routePathname, setRoutePathname] = useState("");
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const [railActive, setRailActive] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [pageKey, setPageKey] = useState(0);
  const lastChatView = useRef<ActiveView>(NEW_CHAT_VIEW);
  const previousPathname = useRef<string | null>(null);
  const chatRedirectPending = useRef(false);
  const autoCollapsed = useRef(false);

  const syncView = useCallback((pathname: string) => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;
    setRoutePathname(pathname);
    setChatTitle(null);

    // Entering a chat from the landing page marks it for a reset, so the
    // landing page looks new when the user comes back (even via another route).
    if (pathname.startsWith(`${CHAT_PATH}/`) && previous === NEW_CHAT_PATH) {
      chatRedirectPending.current = true;
    }
    if (pathname === NEW_CHAT_PATH && chatRedirectPending.current) {
      chatRedirectPending.current = false;
      setPageKey((key) => key + 1);
    }

    const routeView = ROUTE_VIEWS[pathname];
    setRailActive(railIndexForPath(pathname));

    if (pathname === "/app/agents" || pathname.startsWith("/app/agents/")) {
      setActive((current) => {
        if (!UTILITY_VIEW_IDS.has(current.id)) lastChatView.current = current;
        return AGENTS_VIEW;
      });
    } else if (
      pathname === "/app/channels" ||
      pathname.startsWith("/app/channels/")
    ) {
      setActive((current) => {
        if (!UTILITY_VIEW_IDS.has(current.id)) lastChatView.current = current;
        return AGENTS_VIEW;
      });
    } else if (
      pathname === "/app/projects" ||
      pathname.startsWith("/app/projects/")
    ) {
      setActive((current) => {
        if (!UTILITY_VIEW_IDS.has(current.id)) lastChatView.current = current;
        return PROJECTS_VIEW;
      });
    } else if (routeView) {
      setActive((current) => {
        if (!UTILITY_VIEW_IDS.has(current.id)) lastChatView.current = current;
        return routeView;
      });
    } else if (
      pathname === NEW_CHAT_PATH ||
      pathname.startsWith(`${CHAT_PATH}/`)
    ) {
      setActive((current) =>
        ROUTE_VIEW_IDS.has(current.id) ? lastChatView.current : current,
      );
    }
  }, []);

  useEffect(() => {
    if (!routePathname.startsWith(`${CHAT_PATH}/`)) return;
    let alive = true;
    const slug = routePathname.slice(`${CHAT_PATH}/`.length);
    apiRequest<{ chat: { id: string; title: string } }>(
      `/api/chats/${slug}`,
    )
      .then((data) => {
        if (!alive) return;
        setChatTitle(data.chat.title);
        setActive({
          id: data.chat.id,
          label: data.chat.title,
          href: routePathname,
        });
      })
      .catch(() => {
        if (alive) setChatTitle(null);
      });
    return () => {
      alive = false;
    };
  }, [routePathname]);

  useEffect(() => {
    if (!routePathname.startsWith(`${CHAT_PATH}/`)) return;
    const slug = routePathname.slice(`${CHAT_PATH}/`.length);
    const reload = () => {
      apiRequest<{ chat: { id: string; title: string } }>(
        `/api/chats/${slug}`,
      )
        .then((data) => {
          setChatTitle(data.chat.title);
          setActive({
            id: data.chat.id,
            label: data.chat.title,
            href: routePathname,
          });
        })
        .catch(() => undefined);
    };
    window.addEventListener(CHATS_UPDATED, reload);
    return () => window.removeEventListener(CHATS_UPDATED, reload);
  }, [routePathname]);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    if (query.matches) setSidebarOpen(false);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const closeForOnboarding = () => {
      autoCollapsed.current = true;
      setSidebarOpen(false);
    };
    const openForCrew = () => {
      autoCollapsed.current = false;
      setSidebarOpen(true);
    };
    window.addEventListener(AGENTS_EMPTY, closeForOnboarding);
    window.addEventListener(AGENTS_CREATED, openForCrew);
    return () => {
      window.removeEventListener(AGENTS_EMPTY, closeForOnboarding);
      window.removeEventListener(AGENTS_CREATED, openForCrew);
    };
  }, []);

  useEffect(() => {
    if (active.id !== "agents" && autoCollapsed.current) {
      autoCollapsed.current = false;
      setSidebarOpen(true);
    }
  }, [active.id]);

  function changeView(view: ActiveView) {
    if (UTILITY_VIEW_IDS.has(view.id) && !UTILITY_VIEW_IDS.has(active.id)) {
      lastChatView.current = active;
    }
    setActive(view);
    const href = view.href ?? NEW_CHAT_PATH;
    if (window.location.pathname !== href) router.push(href);
  }

  return (
    <SidebarProvider
      className="isolate flex h-dvh overflow-hidden bg-sidebar text-foreground"
      onOpenChange={(open) => {
        if (open) autoCollapsed.current = false;
        setSidebarOpen(open);
      }}
      open={sidebarOpen}
      style={{ "--sidebar-width": "18.5rem" } as CSSProperties}
    >
      <TooltipProvider>
        <Suspense fallback={null}>
          <RouteWatcher onChange={syncView} />
        </Suspense>
        <IconRail active={railActive} onChange={setRailActive} />

        {sidebarOpen ? (
          <button
            aria-label="Close sidebar"
            className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            type="button"
          />
        ) : null}

        <div
          aria-hidden={!sidebarOpen}
          className={cn(
            "relative shrink-0 overflow-hidden transition-[width] duration-[var(--duration-medium)] ease-[var(--ease-smooth-out)] motion-reduce:transition-none",
            "max-lg:absolute max-lg:inset-y-0 max-lg:left-13 max-lg:z-40 max-lg:border-r max-lg:border-sidebar-border max-lg:bg-sidebar max-lg:shadow-xl",
            sidebarOpen ? "w-(--sidebar-width)" : "w-0",
          )}
          data-slot="sidebar-shell"
          data-state={sidebarOpen ? "expanded" : "collapsed"}
          inert={!sidebarOpen}
        >
          <div
            className="h-full w-(--sidebar-width)"
            data-slot="sidebar-shell-content"
          >
            <div
              className={cn(
                "h-full transition-opacity ease-[var(--ease-smooth-out)] motion-reduce:transition-none",
                sidebarOpen
                  ? "opacity-100 delay-100 duration-[var(--duration-quick)]"
                  : "opacity-0 duration-[100ms]",
              )}
              data-slot="sidebar-shell-fade"
            >
              {active.id === "agents" ? (
                <AgentSidebar />
              ) : (
                <NavSidebar active={active} onChange={changeView} />
              )}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col py-2 pr-2">
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
            {/* Agents and channels carry their own identity header. */}
            {routePathname.startsWith("/app/agents") ||
            routePathname.startsWith("/app/channels") ? null : (
              <AppHeader
                onToggleSidebar={() =>
                  setSidebarOpen((open) => {
                    if (!open) autoCollapsed.current = false;
                    return !open;
                  })
                }
                title={chatTitle ?? active.label}
              />
            )}
            <div
              className="min-h-0 flex-1 overflow-y-auto bg-background"
              key={pageKey}
            >
              {children}
            </div>
          </main>
        </div>
      </TooltipProvider>
    </SidebarProvider>
  );
}
