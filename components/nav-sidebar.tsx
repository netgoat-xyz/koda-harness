// components/nav-sidebar.tsx
"use client";

import { motion } from "framer-motion";
import {
  Archive,
  Bot,
  CalendarClock,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Folder,
  FolderPlus,
  Inbox,
  LayoutGrid,
  Lock,
  MessageCircle,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  PlusIcon,
  Search,
  Settings2,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/api";
import {
  ARTIFACTS_PATH,
  INBOX_PATH,
  MEMORIES_PATH,
  NEW_CHAT_PATH,
  SETTINGS_PATH,
  WORKFLOWS_PATH,
  chatHref,
} from "@/lib/chat-route";
import { fetchNotifications } from "@/lib/notifications";
import { setActiveWorkspace } from "@/lib/workspace";
import {
  announce,
  CHATS_UPDATED,
  NOTIFICATIONS_UPDATED,
} from "@/lib/app-events";
import type { ChatSummary, Workspace } from "@/lib/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import Image from "next/image";

export type NavItem = {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconClass?: string;
};
export type NavGroup = { title?: string; items: NavItem[] };

export type ActiveView = { id: string; label: string; href?: string };

export const NEW_CHAT_VIEW: ActiveView = {
  id: "new-chat",
  label: "New Chat",
  href: NEW_CHAT_PATH,
};

export const ARTIFACTS_VIEW: ActiveView = {
  id: "artifacts",
  label: "Artifacts",
  href: ARTIFACTS_PATH,
};

export const INBOX_VIEW: ActiveView = {
  id: "inbox",
  label: "Inbox",
  href: INBOX_PATH,
};

export const MEMORIES_VIEW: ActiveView = {
  id: "memories",
  label: "Memories",
  href: MEMORIES_PATH,
};

export const SETTINGS_VIEW: ActiveView = {
  id: "settings",
  label: "Settings",
  href: SETTINGS_PATH,
};

type SidebarProject = {
  id: string;
  name: string;
  workspace: string;
  chatCount: number;
};

type SidebarPayload = {
  workspaces: Workspace[];
  workspace: Workspace;
  chats: ChatSummary[];
  projects: SidebarProject[];
};

const ROW_CLASS = "h-8 gap-2.5 rounded-md px-2 py-1.5 text-[13px]";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServer() {
  return false;
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getReducedMotionServer,
  );
}

const MotionSidebarMenuItem = motion.create(SidebarMenuItem);

function itemEnter(index: number, reduce: boolean | null) {
  return {
    initial: reduce ? false : { opacity: 0, x: -8 },
    animate: { opacity: 1, x: 0 },
    transition: {
      delay: reduce ? 0 : index * 0.04,
      duration: reduce ? 0 : 0.42,
      ease: EASE,
    },
  };
}

function NavRow({
  isActive,
  className,
  children,
  action,
  ...props
}: React.ComponentProps<typeof SidebarMenuButton> & {
  action?: React.ReactNode;
}) {
  const reduce = usePrefersReducedMotion();
  return (
    <motion.div
      className="relative isolate"
      tabIndex={-1}
      transition={{ damping: 32, stiffness: 500, type: "spring" }}
      whileTap={reduce ? undefined : { scale: 0.985 }}
    >
      {isActive ? (
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 -z-10 rounded-md bg-sidebar-accent"
          data-slot="sidebar-active-indicator"
          layoutId="sidebar-active-item"
          transition={
            reduce
              ? { duration: 0 }
              : { damping: 36, stiffness: 420, type: "spring" }
          }
        />
      ) : null}
      <SidebarMenuButton
        {...props}
        className={cn(
          ROW_CLASS,
          "relative isolate data-[active=true]:bg-transparent",
          className,
        )}
        isActive={isActive}
      >
        {children}
      </SidebarMenuButton>
      {action}
    </motion.div>
  );
}

export function NavSidebar({
  active,
  onChange,
}: {
  active: ActiveView;
  onChange: (view: ActiveView) => void;
}) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [projectList, setProjectList] = useState<SidebarProject[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [query, setQuery] = useState("");
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [addDraft, setAddDraft] = useState("");
  const [ws, setWs] = useState("");
  const [wsOpen, setWsOpen] = useState(false);
  const [wsDialogOpen, setWsDialogOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [wsBusy, setWsBusy] = useState(false);
  const [searchActive, setSearchActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduce = usePrefersReducedMotion();

  useEffect(() => {
    let cancelled = false;
    const url = ws
      ? `/api/sidebar?workspace=${encodeURIComponent(ws)}`
      : "/api/sidebar";
    apiRequest<SidebarPayload>(url)
      .then((data) => {
        if (cancelled) return;
        setWorkspaces(data.workspaces);
        setChats(data.chats);
        setProjectList(data.projects);
        setWs((current) => current || data.workspace.name);
        setActiveWorkspace(data.workspace.name);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not load workspace");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ws, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    function loadUnread() {
      fetchNotifications()
        .then((data) => {
          if (!cancelled) setUnreadCount(data.unread);
        })
        .catch(() => {
          // Counts stay at their last value if the API is unavailable.
        });
    }
    loadUnread();
    const onNotifications = () => loadUnread();
    const onChats = () => setRefreshKey((key) => key + 1);
    window.addEventListener(NOTIFICATIONS_UPDATED, onNotifications);
    window.addEventListener(CHATS_UPDATED, onChats);
    return () => {
      cancelled = true;
      window.removeEventListener(NOTIFICATIONS_UPDATED, onNotifications);
      window.removeEventListener(CHATS_UPDATED, onChats);
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchActive(true);
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        setRenamingId(null);
        setQuery("");
        setSearchActive(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function closeSearch() {
    setQuery("");
    setSearchActive(false);
  }

  async function addEntry() {
    const title = addDraft.trim();
    setAdding(false);
    setAddDraft("");
    if (!title) return;

    try {
      const data = await apiRequest<{ summary: ChatSummary }>("/api/chats", {
        method: "POST",
        body: JSON.stringify({ title, workspace: ws }),
      });
      setChats((current) => [data.summary, ...current]);
      onChange({
        id: data.summary.id,
        label: data.summary.title,
        href: chatHref(data.summary.slug),
      });
      announce(CHATS_UPDATED);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create chat");
    }
  }

  function startRename(entry: ChatSummary) {
    setRenamingId(entry.id);
    setDraft(entry.title);
    setMenuId(null);
  }

  async function commitRename() {
    if (!renamingId) return;
    const next = draft.trim();
    const previous = chats.find((chat) => chat.id === renamingId);
    setRenamingId(null);
    if (!previous || !next || next === previous.title) return;

    try {
      await apiRequest(`/api/chats/${previous.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: next }),
      });
      setChats((current) =>
        current.map((chat) =>
          chat.id === previous.id ? { ...chat, title: next } : chat,
        ),
      );
      if (active.id === previous.id) {
        onChange({
          id: previous.id,
          label: next,
          href: chatHref(previous.slug),
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rename chat");
    }
  }

  async function remove(id: string) {
    setMenuId(null);
    try {
      await apiRequest(`/api/chats/${id}`, { method: "DELETE" });
      setChats((current) => current.filter((chat) => chat.id !== id));
      setRefreshKey((key) => key + 1);
      if (active.id === id) onChange(NEW_CHAT_VIEW);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete chat");
    }
  }

  async function createWorkspace() {
    const name = newWorkspaceName.trim();
    if (!name || wsBusy) return;
    setWsBusy(true);
    try {
      const data = await apiRequest<{ workspace: Workspace }>("/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setWorkspaces((current) => [...current, data.workspace]);
      setActiveWorkspace(data.workspace.name);
      setLoading(true);
      setWs(data.workspace.name);
      announce(NOTIFICATIONS_UPDATED);
      setWsDialogOpen(false);
      setNewWorkspaceName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create workspace");
    } finally {
      setWsBusy(false);
    }
  }

  const currentWorkspace = workspaces.find((item) => item.name === ws);
  const q = query.trim().toLowerCase();
  const normalChats = chats.filter((chat) => !chat.projectId);
  const chatResults = q
    ? chats.filter((chat) => chat.title.toLowerCase().includes(q))
    : [];
  const projectResults = q
    ? projectList.filter((project) => project.name.toLowerCase().includes(q))
    : [];
  const resultCount = chatResults.length + projectResults.length;

  function openProject(project: SidebarProject) {
    onChange({
      id: "projects",
      label: "Projects",
      href: `/app/projects/${project.id}`,
    });
    closeSearch();
  }

  function entryRow(e: ChatSummary, index: number, notification?: boolean) {
    const isActive = active.id === e.id;
    const isRenaming = renamingId === e.id;
    return (
      <MotionSidebarMenuItem key={e.id} {...itemEnter(index, reduce)}>
        {isRenaming ? (
          <Input
            autoFocus
            aria-label="Rename"
            className="h-8"
            onBlur={commitRename}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") commitRename();
              if (ev.key === "Escape") setRenamingId(null);
            }}
            size="sm"
            value={draft}
          />
        ) : (
          <>
            <NavRow
              action={
                <Menu
                  open={menuId === e.id}
                  onOpenChange={(open) => setMenuId(open ? e.id : null)}
                >
                  <MenuTrigger
                    render={
                      <SidebarMenuAction
                        showOnHover
                        aria-label="Options"
                        className={cn(
                          "peer-data-[size=default]/menu-button:top-1/2 top-1/2 size-6 -translate-y-1/2 rounded-md bg-sidebar ring-1 ring-sidebar-border",
                          "transition-[opacity,scale] duration-150 ease-out",
                          "md:scale-90 group-hover/menu-item:scale-100 group-focus-within/menu-item:scale-100",
                          menuId === e.id &&
                            "opacity-100 scale-100 md:opacity-100",
                        )}
                      />
                    }
                  >
                    <MoreHorizontal className="size-3.5" aria-hidden="true" />
                  </MenuTrigger>
                  <MenuPopup align="end" className="w-35">
                    <MenuItem closeOnClick onClick={() => startRename(e)}>
                      <Pencil aria-hidden="true" />
                      Rename
                    </MenuItem>
                    <MenuItem
                      closeOnClick
                      onClick={() => remove(e.id)}
                      variant="destructive"
                    >
                      <Trash2 aria-hidden="true" />
                      Delete
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              }
              aria-current={isActive ? "page" : undefined}
              className="pr-8"
              isActive={isActive}
              onClick={() => {
                onChange({
                  id: e.id,
                  label: e.title,
                  href: chatHref(e.slug),
                });
                closeSearch();
              }}
            >
              <span
                aria-hidden="true"
                className="grid size-3.5 shrink-0 place-items-center"
              >
                <span
                  className={cn(
                    "size-[5px] rounded-full transition-all duration-200",
                    notification
                      ? "scale-100 bg-foreground shadow-[0_0_5px_color-mix(in_srgb,var(--foreground)_45%,transparent)]"
                      : "scale-90 border border-muted-foreground/50 bg-transparent group-hover/menu-button:border-muted-foreground",
                  )}
                />
              </span>
              <span className="min-w-0 flex-1 truncate">{e.title}</span>
              {e.closed ? (
                <span
                  className="flex shrink-0 items-center text-muted-foreground/60"
                  title="Closed"
                >
                  <Lock aria-hidden="true" className="size-3" />
                  <span className="sr-only">(closed)</span>
                </span>
              ) : null}
              {notification && <span className="sr-only">(unread)</span>}
            </NavRow>
          </>
        )}
      </MotionSidebarMenuItem>
    );
  }

  function addRow(label: string, index: number) {
    if (adding) {
      return (
        <MotionSidebarMenuItem {...itemEnter(index, reduce)}>
          <Input
            autoFocus
            aria-label={label}
            className="h-8"
            onBlur={addEntry}
            onChange={(e) => setAddDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addEntry();
              if (e.key === "Escape") {
                setAdding(false);
                setAddDraft("");
              }
            }}
            placeholder="Name…"
            size="sm"
            value={addDraft}
          />
        </MotionSidebarMenuItem>
      );
    }
    return (
      <MotionSidebarMenuItem {...itemEnter(index, reduce)}>
        <NavRow
          className="text-muted-foreground/70 hover:text-foreground"
          onClick={() => {
            setAdding(true);
            setAddDraft("");
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{label}</span>
        </NavRow>
      </MotionSidebarMenuItem>
    );
  }

  function projectRow(project: SidebarProject, index: number) {
    return (
      <MotionSidebarMenuItem
        key={`project-${project.id}`}
        {...itemEnter(index, reduce)}
      >
        <NavRow onClick={() => openProject(project)}>
          <Folder
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          <Badge
            className="shrink-0 tabular-nums"
            size="sm"
            variant="secondary"
          >
            {project.chatCount}
          </Badge>
        </NavRow>
      </MotionSidebarMenuItem>
    );
  }

  const quick: {
    id: string;
    label: string;
    title: string;
    href?: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: "new-chat",
      label: "New chat",
      title: "New Chat",
      href: NEW_CHAT_PATH,
      icon: MessageCircle,
    },
    {
      id: "artifacts",
      label: "Artifacts",
      title: "Artifacts",
      href: ARTIFACTS_PATH,
      icon: Archive,
    },
    {
      id: "projects",
      label: "Projects",
      title: "Projects",
      href: "/app/projects",
      icon: FolderPlus,
    },
    {
      id: "memories",
      label: "Memories",
      title: "Memories",
      href: MEMORIES_PATH,
      icon: NotebookPen,
    },
    {
      id: "agents",
      label: "Agents",
      title: "Agents",
      href: "/app/agents",
      icon: Bot,
    },
    {
      id: "marketplace",
      label: "Marketplace",
      title: "Marketplace",
      href: "/app/marketplace",
      icon: Store,
    },
    {
      id: "workflows",
      label: "Workflows",
      title: "Workflows",
      href: WORKFLOWS_PATH,
      icon: CalendarClock,
    },
    {
      id: "settings",
      label: "Settings",
      title: "Settings",
      href: SETTINGS_PATH,
      icon: Settings2,
    },
  ];

  return (
    <Sidebar className="relative" collapsible="none">
      <SidebarHeader className="h-12 flex-row items-center justify-between gap-2 px-3 py-0">
        <InputGroup className="mr-2 h-8 max-w-50 border-sidebar-border bg-card/40 text-[13px] shadow-none sm:text-[13px]">
          <InputGroupInput
            ref={searchRef}
            aria-label="Search or ask"
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.trim()) setSearchActive(true);
            }}
            onClick={() => setSearchActive(true)}
            onFocus={() => setSearchActive(true)}
            placeholder="Search or ask"
            type="search"
            value={query}
          />
          <InputGroupAddon>
            <Search className="size-3.5" aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupAddon align="inline-end">
            {query || searchActive ? (
              <Button
                aria-label="Close search"
                onClick={closeSearch}
                size="icon-xs"
                variant="ghost"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Kbd>⌘K</Kbd>
            )}
          </InputGroupAddon>
        </InputGroup>

        <div className="flex items-center gap-1 rounded-md border border-border bg-card/40">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-current={active.id === "inbox" ? "page" : undefined}
                  aria-label={
                    unreadCount
                      ? `Inbox, ${unreadCount} unread`
                      : "Inbox"
                  }
                  className={cn(
                    "relative rounded-md",
                    active.id === "inbox" && "bg-accent text-accent-foreground",
                  )}
                  onClick={() => onChange(INBOX_VIEW)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <Inbox className="size-4" aria-hidden="true" />
              <span
                className="t-badge inbox-badge"
                data-open={unreadCount > 0}
                aria-hidden="true"
              >
                <span className="t-badge-dot size-1.5 rounded-full bg-destructive ring-2 ring-sidebar" />
              </span>
            </TooltipTrigger>
            <TooltipPopup>Inbox</TooltipPopup>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-current={active.id === "memories" ? "page" : undefined}
                  aria-label="Memories and notes"
                  className={cn(
                    "rounded-md",
                    active.id === "memories" &&
                      "bg-accent text-accent-foreground",
                  )}
                  onClick={() => onChange(MEMORIES_VIEW)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <NotebookPen className="size-4" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>Memories &amp; notes</TooltipPopup>
          </Tooltip>
        </div>
      </SidebarHeader>

      <SidebarContent className="relative mt-2 gap-0 px-2.5 pb-2">
        <nav
          aria-label="Primary"
          aria-hidden={searchActive || undefined}
          className={cn(
            "flex min-h-0 flex-col transition-opacity duration-[var(--duration-quick)] ease-[var(--ease-out)] motion-reduce:transition-none",
            searchActive && "pointer-events-none opacity-0",
          )}
          inert={searchActive}
        >
          <>
              <SidebarGroup className="mt-2 p-0">
                <SidebarMenu className="gap-0.5">
                  {quick.map((it, index) => {
                    const Icon = it.icon!;
                    const isActive = active.id === it.id;
                    return (
                      <MotionSidebarMenuItem
                        key={it.id}
                        {...itemEnter(index, reduce)}
                      >
                        <NavRow
                          aria-current={isActive ? "page" : undefined}
                          isActive={isActive}
                          onClick={() =>
                            onChange({
                              id: it.id,
                              label: it.title,
                              href: it.href,
                            })
                          }
                        >
                          <Icon className="size-4" aria-hidden="true" />
                          <span>{it.label}</span>
                        </NavRow>
                      </MotionSidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroup>
              <div className="my-2 flex items-center gap-2 px-2">
                <div className="h-px flex-1 bg-border" />
                <div className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
                  Chats
                </div>
                <Badge size="sm" variant="secondary">
                  {normalChats.length}
                </Badge>
              </div>
              <SidebarGroup className="p-0">
                <SidebarMenu className="gap-0.5">
                  {loading && normalChats.length === 0 && (
                    <div aria-label="Loading chats" className="px-2 py-1">
                      <div className="h-8 animate-pulse rounded-md bg-sidebar-accent" />
                    </div>
                  )}
                  {normalChats.map((entry, index) =>
                    entryRow(entry, index + quick.length + 1),
                  )}
                  {error && (
                    <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] text-destructive-foreground">
                      <span className="min-w-0 flex-1 truncate">{error}</span>
                      <button
                        className="shrink-0 underline"
                        onClick={() => {
                          setLoading(true);
                          setRefreshKey((key) => key + 1);
                        }}
                        type="button"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {addRow("New Chat", normalChats.length + quick.length + 1)}
                </SidebarMenu>
              </SidebarGroup>

              <div className="my-2 flex items-center gap-2 px-2">
                <div className="h-px flex-1 bg-border" />
                <div className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
                  Projects
                </div>
              </div>
              <Collapsible onOpenChange={setProjectsOpen} open={projectsOpen}>
                <SidebarGroup className="p-0">
                  <motion.div
                    className="group/project relative"
                    {...itemEnter(
                      quick.length + normalChats.length + 2,
                      reduce,
                    )}
                  >
                    <SidebarGroupLabel
                      className="h-auto w-full gap-1 px-2 pb-1 pt-2 text-[11px] text-muted-foreground/80 hover:text-foreground"
                      render={<CollapsibleTrigger />}
                    >
                      <motion.span
                        animate={{ rotate: projectsOpen ? 90 : 0 }}
                        className="flex size-3 items-center justify-center"
                        transition={{
                          duration: reduce ? 0 : 0.2,
                          ease: EASE,
                        }}
                      >
                        <ChevronRight aria-hidden="true" className="size-3" />
                      </motion.span>
                      <span className="min-w-0 flex-1 truncate text-left">
                        All projects
                      </span>
                    </SidebarGroupLabel>
                  </motion.div>
                  <CollapsiblePanel>
                    <SidebarMenu className="gap-0.5 pt-1">
                      {projectList.map((project, index) =>
                        projectRow(project, index),
                      )}
                      {!loading && projectList.length === 0 && (
                        <p className="px-2 py-1.5 text-[11px] text-muted-foreground/60">
                          No projects in this workspace yet.
                        </p>
                      )}
                      <MotionSidebarMenuItem
                        {...itemEnter(
                          quick.length +
                            normalChats.length +
                            projectList.length +
                            2,
                          reduce,
                        )}
                      >
                        <NavRow
                          className="text-muted-foreground/70 hover:text-foreground"
                          onClick={() => {
                            onChange({
                              id: "projects",
                              label: "Projects",
                              href: "/app/projects",
                            });
                            closeSearch();
                          }}
                        >
                          <FolderPlus
                            aria-hidden="true"
                            className="size-4"
                          />
                          <span>Browse projects</span>
                        </NavRow>
                      </MotionSidebarMenuItem>
                    </SidebarMenu>
                  </CollapsiblePanel>
                </SidebarGroup>
              </Collapsible>
            </>
        </nav>

        <div
          aria-hidden={!searchActive}
          className="t-panel-slide absolute inset-0 z-10 flex min-h-0 flex-col overflow-y-auto bg-sidebar px-2.5 pb-2"
          data-open={searchActive}
          data-slot="sidebar-search-panel"
          inert={!searchActive}
        >
          <SidebarGroup className="p-0">
            <SidebarGroupLabel className="h-auto px-2 pb-1 pt-3 text-[11px] text-muted-foreground/80">
              <span className="flex-1">Results</span>
              <Badge size="sm" variant="secondary">
                {resultCount}
              </Badge>
            </SidebarGroupLabel>
            {!q ? (
              <Empty className="flex-none gap-3 px-3 py-8">
                <EmptyMedia className="mb-0" variant="icon">
                  <Search aria-hidden="true" />
                </EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle className="text-sm">Search your workspace</EmptyTitle>
                  <EmptyDescription className="text-xs">
                    Find chats and projects by name.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : resultCount === 0 ? (
              <Empty className="flex-none gap-3 px-3 py-8">
                <EmptyMedia className="mb-0" variant="icon">
                  <Search aria-hidden="true" />
                </EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle className="text-sm">No matches</EmptyTitle>
                  <EmptyDescription className="text-xs">
                    Nothing found for “{query.trim()}”.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    className="text-info-foreground"
                    onClick={closeSearch}
                    size="sm"
                    variant="link"
                  >
                    Clear search
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <SidebarMenu className="gap-0.5">
                {projectResults.map((project, index) =>
                  projectRow(project, index),
                )}
                {chatResults.map((entry, index) =>
                  entryRow(entry, projectResults.length + index),
                )}
              </SidebarMenu>
            )}
          </SidebarGroup>
        </div>
      </SidebarContent>

      <SidebarSeparator className="mx-0" />

      <SidebarFooter className="flex-row items-center gap-1 px-2.5 py-2">
        <Menu onOpenChange={setWsOpen} open={wsOpen}>
          <MenuTrigger
            render={
              <SidebarMenuButton className="h-8 min-w-0 flex-1 gap-2 rounded-md p-1.5" />
            }
          >
            <Avatar className="size-6 rounded">
              {currentWorkspace?.image && (
                <AvatarImage
                  src={currentWorkspace.image}
                  alt="Workspace avatar"
                  className="size-6 rounded"
                  loading="lazy"
                  width={24}
                  height={24}
                  keepMounted
                />
              )}

              <AvatarFallback className="rounded bg-linear-to-br text-[11px] leading-none">
                {(ws || "K").slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
              {ws}
            </span>
            <ChevronsUpDown
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </MenuTrigger>
          <MenuPopup align="start" className="w-60 shadow-md" side="top">
            <MenuRadioGroup
              onValueChange={(value) => {
                setLoading(true);
                setWs(String(value));
              }}
              value={ws}
            >
              {workspaces.map((workspace) => (
                <MenuRadioItem
                  closeOnClick
                  key={workspace.id}
                  value={workspace.name}
                >
                  <span className="flex items-center gap-2">
                    {workspace.image ? (
                      <Image
                        src={workspace.image}
                        alt={workspace.name}
                        className="size-6 rounded-sm"
                        loading="lazy"
                        width={30}
                        height={30}
                      />
                    ) : (
                      <span className="grid size-6 place-items-center rounded-sm bg-secondary text-[10px] font-semibold">
                        {workspace.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="flex-1 truncate">{workspace.name}</span>
                  </span>
                </MenuRadioItem>
              ))}
              <div className="border-t border-border py-1 -mx-1 mt-1.5" />
              <Button
                className="min-w-full shadow-sm"
                onClick={() => {
                  setWsOpen(false);
                  setWsDialogOpen(true);
                }}
                size="icon-sm"
                variant="outline"
              >
                <PlusIcon /> Create new workspace
              </Button>
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-current={active.id === "help" ? "page" : undefined}
                aria-label="Help and docs"
                className={cn(
                  "relative shrink-0",
                  active.id === "help" && "bg-accent text-accent-foreground",
                )}
                onClick={() =>
                  onChange({
                    id: "help",
                    label: "Help & docs",
                    href: "/app/help",
                  })
                }
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <CircleHelp className="size-4" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>Help &amp; docs</TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-current={active.id === "products" ? "page" : undefined}
                aria-label="All products"
                className={cn(
                  "shrink-0",
                  active.id === "products" &&
                    "bg-accent text-accent-foreground",
                )}
                onClick={() =>
                  onChange({
                    id: "products",
                    label: "All products",
                    href: "/app/products",
                  })
                }
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <LayoutGrid className="size-4" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>All products</TooltipPopup>
        </Tooltip>
      </SidebarFooter>

      <Dialog onOpenChange={setWsDialogOpen} open={wsDialogOpen}>
        <DialogPopup>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void createWorkspace();
            }}
          >
            <DialogHeader>
              <DialogTitle>New workspace</DialogTitle>
              <DialogDescription>
                Create a separate space for chats, memories, and inbox events.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input
                aria-label="Workspace name"
                autoFocus
                onChange={(event) => setNewWorkspaceName(event.target.value)}
                placeholder="Workspace name"
                value={newWorkspaceName}
              />
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setWsDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                disabled={wsBusy || !newWorkspaceName.trim()}
                type="submit"
              >
                {wsBusy ? "Creating…" : "Create workspace"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </Sidebar>
  );
}
