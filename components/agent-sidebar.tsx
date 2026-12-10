"use client";

import {
  ArrowUpDown,
  Check,
  CircleAlert,
  Crown,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  LoaderCircle,
  Mail,
  MailOpen,
  MessageCircle,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type DragEvent,
} from "react";
import { AgentAvatar } from "@/components/agent-avatar";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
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
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import {
  createAgent,
  createAgentFolder,
  deleteAgent,
  deleteAgentFolder,
  fetchAgents,
  markAgentRead,
  renameAgentFolder,
  updateAgent,
} from "@/lib/agents";
import {
  createChannel,
  fetchChannels,
  updateChannel,
} from "@/lib/channels";
import {
  AGENT_GROUPS,
  formatSideDate,
  groupForAgent,
  previewOf,
} from "@/lib/agent-groups";
import {
  announce,
  announceAgentChange,
  AGENTS_CREATED,
  AGENTS_EMPTY,
  AGENTS_UPDATED,
  CHANNELS_UPDATED,
} from "@/lib/app-events";
import type { Agent, AgentFolder, ChannelSummary } from "@/lib/types";
import { isChiefOfStaff } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The agents chat list, messenger-style: search + filter + compose on top,
 * All/Unread underline tabs, pinned specialists, collapsible role sections,
 * and a connection banner docked at the foot.
 */

type Connection = "checking" | "online" | "offline";
type SortMode = "recent" | "name";

const CONNECTION_TEXT: Record<Connection, string> = {
  checking: "Reconnecting to your computer…",
  online: "",
  offline: "Can't reach your computer",
};

export function AgentSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [folders, setFolders] = useState<AgentFolder[]>([]);
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [sort, setSort] = useState<SortMode>("recent");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [connection, setConnection] = useState<Connection>("checking");
  const [healthAttempt, setHealthAttempt] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [role, setRole] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [renameTarget, setRenameTarget] = useState<Agent | null>(null);
  const [renameRole, setRenameRole] = useState("");
  const [renameName, setRenameName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderTarget, setFolderTarget] = useState<AgentFolder | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderDeleteTarget, setFolderDeleteTarget] =
    useState<AgentFolder | null>(null);
  const [moveTarget, setMoveTarget] = useState<Agent | null>(null);
  const [channelDialogOpen, setChannelDialogOpen] = useState(false);
  const [channelName, setChannelName] = useState("");
  const [channelAgentIds, setChannelAgentIds] = useState<string[]>([]);
  const [channelBusy, setChannelBusy] = useState(false);
  const [channelError, setChannelError] = useState("");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [draggingAgent, setDraggingAgent] = useState<string | null>(null);
  const announcedEmpty = useRef(false);

  const activeId = pathname.startsWith("/app/agents/")
    ? pathname.split("/")[3]
    : null;
  const activeChannelId = pathname.startsWith("/app/channels/")
    ? pathname.split("/")[3]
    : null;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchAgents(),
      fetchChannels().catch(() => ({ channels: [] as ChannelSummary[] })),
    ])
      .then(([data, channelData]) => {
        if (cancelled) return;
        setAgents(data.agents);
        setFolders(data.folders ?? []);
        setChannels(channelData.channels);
        setLoadError("");
        if (data.agents.length === 0) {
          if (!announcedEmpty.current) {
            announcedEmpty.current = true;
            announce(AGENTS_EMPTY);
          }
        } else {
          announcedEmpty.current = false;
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setLoadError(
            cause instanceof Error ? cause.message : "Could not load agents",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    const reload = () => setRefreshKey((key) => key + 1);
    window.addEventListener(AGENTS_UPDATED, reload);
    window.addEventListener(CHANNELS_UPDATED, reload);
    return () => {
      window.removeEventListener(AGENTS_UPDATED, reload);
      window.removeEventListener(CHANNELS_UPDATED, reload);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { ok?: boolean }) => {
        if (!cancelled) setConnection(data.ok ? "online" : "offline");
      })
      .catch(() => {
        if (!cancelled) setConnection("offline");
      });
    return () => {
      cancelled = true;
    };
  }, [healthAttempt]);

  const q = query.trim().toLowerCase();
  const matches = (agent: Agent) =>
    !q || `${agent.role} ${agent.name} ${agent.message}`.toLowerCase().includes(q);

  const grouped = useMemo(() => {
    const inTab = agents.filter(
      (agent) => matches(agent) && (tab === "all" || agent.unread),
    );
    const sorted = [...inTab].sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    const pinned = sorted.filter((agent) => agent.featured);
    const rest = sorted.filter((agent) => !agent.featured);
    const folderIds = new Set(folders.map((folder) => folder.id));
    const folderSections = folders.map((folder) => ({
      folder,
      items: rest.filter((agent) => agent.folderId === folder.id),
    }));
    const groups = AGENT_GROUPS.map((group) => ({
      group,
      items: rest.filter(
        (agent) =>
          (!agent.folderId || !folderIds.has(agent.folderId)) &&
          groupForAgent(agent).id === group.id,
      ),
    })).filter((section) => section.items.length > 0);
    return {
      featured: pinned,
      folderSections,
      sections: groups,
      unreadCount: agents.filter((agent) => agent.unread).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents, folders, q, tab, sort]);

  const { featured, folderSections, sections, unreadCount } = grouped;
  const allSectionIds = [
    ...folderSections.map((section) => `folder:${section.folder.id}`),
    ...sections.map((section) => section.group.id),
  ];
  const anyExpanded = allSectionIds.some((id) => !collapsed.has(id));

  function toggleGroup(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllGroups() {
    setCollapsed(anyExpanded ? new Set(allSectionIds) : new Set());
  }

  async function select(agent: Agent) {
    if (agent.unread) {
      try {
        const data = await markAgentRead(agent.id);
        setAgents((current) =>
          current.map((item) => (item.id === agent.id ? data.agent : item)),
        );
      } catch {
        // The chat can still open if the read receipt fails.
      }
    }
    router.push(`/app/agents/${agent.id}`);
  }

  function selectChannel(channel: ChannelSummary) {
    router.push(`/app/channels/${channel.id}`);
  }

  function openFolderDialog(folder?: AgentFolder) {
    setFolderTarget(folder ?? null);
    setFolderName(folder?.name ?? "");
    setActionError("");
    setFolderDialogOpen(true);
  }

  async function submitFolder(event: FormEvent) {
    event.preventDefault();
    const label = folderName.trim();
    if (!label || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    try {
      if (folderTarget) {
        const data = await renameAgentFolder(folderTarget.id, label);
        setFolders((current) =>
          current.map((folder) =>
            folder.id === data.folder.id
              ? { ...folder, name: data.folder.name }
              : folder,
          ),
        );
      } else {
        const data = await createAgentFolder(label);
        setFolders((current) => [...current, data.folder]);
      }
      setFolderDialogOpen(false);
      setFolderName("");
      setFolderTarget(null);
      announce(AGENTS_UPDATED);
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not save folder",
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmDeleteFolder() {
    if (!folderDeleteTarget || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    try {
      await deleteAgentFolder(folderDeleteTarget.id);
      setFolders((current) =>
        current.filter((folder) => folder.id !== folderDeleteTarget.id),
      );
      setAgents((current) =>
        current.map((agent) =>
          agent.folderId === folderDeleteTarget.id
            ? { ...agent, folderId: undefined }
            : agent,
        ),
      );
      setFolderDeleteTarget(null);
      announce(AGENTS_UPDATED);
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "Could not delete folder",
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function moveAgentToFolder(agentId: string, folderId: string | null) {
    const previous = agents.find((agent) => agent.id === agentId);
    setAgents((current) =>
      current.map((agent) =>
        agent.id === agentId
          ? { ...agent, folderId: folderId ?? undefined }
          : agent,
      ),
    );
    try {
      const data = await updateAgent(agentId, { folderId });
      setAgents((current) =>
        current.map((agent) =>
          agent.id === data.agent.id ? data.agent : agent,
        ),
      );
      announce(AGENTS_UPDATED);
    } catch (cause) {
      if (previous) {
        setAgents((current) =>
          current.map((agent) => (agent.id === agentId ? previous : agent)),
        );
      }
      setError(
        cause instanceof Error ? cause.message : "Could not move agent",
      );
    }
  }

  async function addAgentToChannel(channel: ChannelSummary, agentId: string) {
    if (channel.agentIds.includes(agentId)) return;
    if (channel.agentIds.length >= 12) {
      setError("A channel can hold up to 12 agents.");
      return;
    }
    setChannels((current) =>
      current.map((item) =>
        item.id === channel.id
          ? {
              ...item,
              agentIds: [...item.agentIds, agentId],
              participants: [
                ...item.participants,
                ...agents
                  .filter((agent) => agent.id === agentId)
                  .map((agent) => ({
                    id: agent.id,
                    name: agent.name,
                    role: agent.role,
                    color: agent.color,
                    shape: agent.shape,
                    seed: agent.seed,
                  })),
              ],
            }
          : item,
      ),
    );
    try {
      const data = await updateChannel(channel.id, {
        agentIds: [...channel.agentIds, agentId],
      });
      setChannels((current) =>
        current.map((item) => (item.id === channel.id ? { ...data.channel } : item)),
      );
      announce(CHANNELS_UPDATED);
    } catch (cause) {
      setChannels((current) =>
        current.map((item) => (item.id === channel.id ? channel : item)),
      );
      setError(
        cause instanceof Error ? cause.message : "Could not add agent to channel",
      );
    }
  }

  function dragAgent(event: DragEvent, agent: Agent) {
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData("application/x-koda-agent", agent.id);
    event.dataTransfer.setData("text/plain", agent.name);
    setDraggingAgent(agent.id);
  }

  function agentIdFromDrop(event: DragEvent) {
    return event.dataTransfer.getData("application/x-koda-agent");
  }

  async function submitChannel(event: FormEvent) {
    event.preventDefault();
    const label = channelName.trim();
    if (!label || !channelAgentIds.length || channelBusy) return;
    setChannelBusy(true);
    setChannelError("");
    try {
      const data = await createChannel({
        name: label,
        agentIds: channelAgentIds,
      });
      setChannels((current) => [data.channel, ...current]);
      setChannelDialogOpen(false);
      setChannelName("");
      setChannelAgentIds([]);
      announce(CHANNELS_UPDATED);
      router.push(`/app/channels/${data.channel.id}`);
    } catch (cause) {
      setChannelError(
        cause instanceof Error ? cause.message : "Could not create channel",
      );
    } finally {
      setChannelBusy(false);
    }
  }

  function toggleChannelAgent(agentId: string) {
    setChannelAgentIds((current) =>
      current.includes(agentId)
        ? current.filter((id) => id !== agentId)
        : [...current, agentId],
    );
  }

  async function markAllRead() {
    const unread = agents.filter((agent) => agent.unread);
    if (!unread.length) return;
    try {
      await Promise.all(
        unread.map((agent) => updateAgent(agent.id, { unread: false })),
      );
      setAgents((current) =>
        current.map((agent) => ({ ...agent, unread: false })),
      );
      announce(AGENTS_UPDATED);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update agents",
      );
    }
  }

  async function submitAgent(event: FormEvent) {
    event.preventDefault();
    if (!role.trim() || !name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await createAgent({ role, name });
      setAgents((current) => [...current, data.agent]);
      setDialogOpen(false);
      setRole("");
      setName("");
      announce(AGENTS_UPDATED);
      announce(AGENTS_CREATED);
      router.push(`/app/agents/${data.agent.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create agent");
    } finally {
      setBusy(false);
    }
  }

  function startRename(agent: Agent) {
    setRenameTarget(agent);
    setRenameRole(agent.role);
    setRenameName(agent.name);
    setActionError("");
  }

  async function submitRename(event: FormEvent) {
    event.preventDefault();
    if (!renameTarget || !renameRole.trim() || !renameName.trim() || actionBusy) {
      return;
    }
    setActionBusy(true);
    setActionError("");
    try {
      const data = await updateAgent(renameTarget.id, {
        role: renameRole,
        name: renameName,
      });
      setAgents((current) =>
        current.map((agent) => (agent.id === data.agent.id ? data.agent : agent)),
      );
      setRenameTarget(null);
      announce(AGENTS_UPDATED);
      announceAgentChange({
        id: data.agent.id,
        role: data.agent.role,
        name: data.agent.name,
      });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not rename agent");
    } finally {
      setActionBusy(false);
    }
  }

  async function toggleUnread(agent: Agent) {
    try {
      const data = await updateAgent(agent.id, { unread: !agent.unread });
      setAgents((current) =>
        current.map((item) => (item.id === data.agent.id ? data.agent : item)),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update agent");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    try {
      await deleteAgent(deleteTarget.id);
      setAgents((current) => current.filter((agent) => agent.id !== deleteTarget.id));
      if (activeId === deleteTarget.id) router.push("/app/agents");
      announceAgentChange({ id: deleteTarget.id, deleted: true });
      announce(AGENTS_UPDATED);
      setDeleteTarget(null);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not delete agent");
    } finally {
      setActionBusy(false);
    }
  }

  function agentMenu(agent: Agent) {
    return (
      <ContextMenuPopup>
        <ContextMenuItem closeOnClick onClick={() => void select(agent)}>
          <MessageCircle aria-hidden="true" />
          Open chat
        </ContextMenuItem>
        <ContextMenuItem closeOnClick onClick={() => startRename(agent)}>
          <Pencil aria-hidden="true" />
          Rename
        </ContextMenuItem>
        <ContextMenuItem closeOnClick onClick={() => void toggleUnread(agent)}>
          {agent.unread ? (
            <MailOpen aria-hidden="true" />
          ) : (
            <Mail aria-hidden="true" />
          )}
          {agent.unread ? "Mark as read" : "Mark as unread"}
        </ContextMenuItem>
        <ContextMenuItem
          closeOnClick
          onClick={() => {
            setMoveTarget(agent);
            setActionError("");
          }}
        >
          <Folder aria-hidden="true" />
          Move to folder…
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          closeOnClick
          onClick={() => {
            setDeleteTarget(agent);
            setActionError("");
          }}
          variant="destructive"
        >
          <Trash2 aria-hidden="true" />
          Delete
        </ContextMenuItem>
      </ContextMenuPopup>
    );
  }

  function rowActions(agent: Agent) {
    return (
      <div className="absolute top-1/2 right-1.5 z-10 -translate-y-1/2 opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100">
        <Menu>
          <MenuTrigger
            render={
              <Button
                aria-label={`Actions for ${agent.name}`}
                className="text-muted-foreground hover:text-foreground"
                size="icon-xs"
                type="button"
                variant="ghost"
              />
            }
          >
            <MoreVertical aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end" className="w-44">
            <MenuItem onClick={() => void select(agent)}>
              <MessageCircle aria-hidden="true" />
              Open chat
            </MenuItem>
            <MenuItem onClick={() => startRename(agent)}>
              <Pencil aria-hidden="true" />
              Rename
            </MenuItem>
            <MenuItem onClick={() => void toggleUnread(agent)}>
              {agent.unread ? (
                <MailOpen aria-hidden="true" />
              ) : (
                <Mail aria-hidden="true" />
              )}
              {agent.unread ? "Mark as read" : "Mark as unread"}
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMoveTarget(agent);
                setActionError("");
              }}
            >
              <Folder aria-hidden="true" />
              Move to folder…
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              onClick={() => {
                setDeleteTarget(agent);
                setActionError("");
              }}
              variant="destructive"
            >
              <Trash2 aria-hidden="true" />
              Delete
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
    );
  }

  function chatRow(agent: Agent) {
    return (
      <li className="group/row relative" key={agent.id}>
        <ContextMenu>
          <ContextMenuTrigger className="block">
            <button
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors duration-150 hover:bg-sidebar-accent focus-visible:bg-sidebar-accent",
                activeId === agent.id && "bg-secondary",
                draggingAgent === agent.id && "opacity-45",
              )}
              draggable
              onDragEnd={() => setDraggingAgent(null)}
              onDragStart={(event) => dragAgent(event, agent)}
              onClick={() => void select(agent)}
              type="button"
            >
              <span className="relative shrink-0">
                <AgentAvatar agent={agent} size={38} />
                {agent.unread ? (
                  <span
                    aria-label="Unread"
                    className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-info ring-2 ring-sidebar"
                  />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={cn(
                      "truncate text-[13px] leading-5",
                      agent.unread
                        ? "font-semibold text-foreground"
                        : "font-medium text-foreground/90",
                    )}
                  >
                    {agent.name}
                  </span>
                  {isChiefOfStaff(agent) ? (
                    <span
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-amber-400/15 px-1.5 py-px text-[9px] font-medium text-amber-300"
                      title="Chief of Staff"
                    >
                      <Crown aria-hidden="true" className="size-2.5" />
                      Chief
                    </span>
                  ) : (
                    <span className="max-w-28 shrink truncate rounded-md bg-secondary px-1.5 py-px text-[9.5px] font-medium text-muted-foreground">
                      {agent.role}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block truncate text-[11.5px] leading-4",
                    agent.unread ? "text-foreground/80" : "text-muted-foreground",
                  )}
                >
                  {previewOf(agent.message) || "No messages yet"}
                </span>
              </span>
              <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground/70 transition-opacity duration-150 group-hover/row:opacity-0 group-has-[[data-popup-open]]/row:opacity-0">
                {agent.dateLabel ?? formatSideDate(agent.updatedAt)}
              </span>
            </button>
          </ContextMenuTrigger>
          {agentMenu(agent)}
        </ContextMenu>
        {rowActions(agent)}
      </li>
    );
  }

  function channelRow(channel: ChannelSummary) {
    const dropKey = `channel:${channel.id}`;
    return (
      <li
        className={cn(
          "group/channel relative rounded-lg transition-shadow duration-150",
          dropTarget === dropKey &&
            "ring-2 ring-info/60 ring-offset-1 ring-offset-sidebar",
        )}
        key={channel.id}
        onDragLeave={() =>
          setDropTarget((current) => (current === dropKey ? null : current))
        }
        onDragOver={(event) => {
          if (!draggingAgent) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDropTarget(dropKey);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDropTarget(null);
          const agentId = agentIdFromDrop(event);
          if (agentId) void addAgentToChannel(channel, agentId);
        }}
      >
        <button
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors duration-150 hover:bg-sidebar-accent focus-visible:bg-sidebar-accent",
            activeChannelId === channel.id && "bg-secondary",
          )}
          onClick={() => selectChannel(channel)}
          title={
            channel.participants.map((agent) => agent.name).join(", ") ||
            "Empty channel"
          }
          type="button"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
            <Hash aria-hidden="true" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[13px] font-medium text-foreground">
                {channel.name}
              </span>
              <span className="shrink-0 rounded-md bg-secondary px-1.5 py-px text-[9.5px] font-medium tabular-nums text-muted-foreground">
                {channel.agentIds.length}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] leading-4 text-muted-foreground">
              {channel.preview ||
                channel.participants.map((agent) => agent.name).join(", ") ||
                "Add agents to start"}
            </span>
          </span>
        </button>
      </li>
    );
  }

  const bannerError = error || (loadError && agents.length > 0 ? loadError : "");

  return (
    <Sidebar
      aria-label="Agents sidebar"
      className="agents-theme relative"
      collapsible="none"
      data-slot="agent-sidebar"
    >
      <SidebarHeader className="gap-2.5 p-3 pb-1.5">
        <div className="flex items-center gap-1.5">
          <InputGroup className="h-9 min-w-0 flex-1 rounded-full border-transparent bg-secondary transition-colors duration-150 focus-within:border-border focus-within:bg-secondary">
            <InputGroupAddon>
              <Search aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search agents"
              className="text-[12.5px] placeholder:text-muted-foreground/70"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              type="search"
              value={query}
            />
          </InputGroup>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label="Filter and sort"
                  className="size-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                  size="icon"
                  type="button"
                  variant="ghost"
                />
              }
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
            </MenuTrigger>
            <MenuPopup align="end" className="w-48">
              <MenuItem onClick={() => setSort("recent")}>
                <ArrowUpDown aria-hidden="true" />
                Recent activity
                {sort === "recent" ? (
                  <Check aria-hidden="true" className="ms-auto size-3.5" />
                ) : null}
              </MenuItem>
              <MenuItem onClick={() => setSort("name")}>
                <ArrowUpDown aria-hidden="true" />
                Name A–Z
                {sort === "name" ? (
                  <Check aria-hidden="true" className="ms-auto size-3.5" />
                ) : null}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                disabled={unreadCount === 0}
                onClick={() => void markAllRead()}
              >
                <MailOpen aria-hidden="true" />
                Mark all as read
              </MenuItem>
            </MenuPopup>
          </Menu>
          <Button
            aria-label="New agent"
            className="size-9 shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
            onClick={() => setDialogOpen(true)}
            size="icon"
            type="button"
          >
            <Plus aria-hidden="true" className="size-4" />
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Tabs
            onValueChange={(value) => setTab(value as "all" | "unread")}
            value={tab}
          >
            <TabsList
              className="gap-4 bg-transparent p-0 text-muted-foreground"
              variant="underline"
            >
              <TabsTab
                className="h-8 rounded-none px-0.5 text-[12.5px] font-medium data-active:text-foreground"
                value="all"
              >
                All
              </TabsTab>
              <TabsTab
                className="h-8 rounded-none px-0.5 text-[12.5px] font-medium data-active:text-foreground"
                value="unread"
              >
                Unread
                {unreadCount > 0 ? (
                  <span className="ms-1.5 rounded-full bg-info/20 px-1.5 py-px text-[9.5px] font-semibold tabular-nums text-info">
                    {unreadCount}
                  </span>
                ) : null}
              </TabsTab>
            </TabsList>
          </Tabs>
          <Button
            aria-label="New folder"
            className="size-7 text-muted-foreground/70 hover:text-foreground"
            onClick={() => openFolderDialog()}
            size="icon-xs"
            title="New folder"
            type="button"
            variant="ghost"
          >
            <FolderPlus aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            aria-label={anyExpanded ? "Collapse all sections" : "Expand all sections"}
            className="size-7 text-muted-foreground/70 hover:text-foreground"
            onClick={toggleAllGroups}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {anyExpanded ? (
              <FolderOpen aria-hidden="true" className="size-3.5" />
            ) : (
              <Folder aria-hidden="true" className="size-3.5" />
            )}
          </Button>
        </div>
      </SidebarHeader>

      <SidebarContent className="ag-scroll px-2 pb-2">
        {bannerError ? (
          <p
            className="mx-1 mb-2 rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[11px] text-destructive-foreground"
            role="alert"
          >
            {bannerError}
          </p>
        ) : null}

        <section className="mb-1">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <Users aria-hidden="true" className="size-3.5" />
              Channels
            </span>
            <button
              aria-label="New channel"
              className="grid size-5 place-items-center rounded-md text-muted-foreground/70 outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                setChannelError("");
                setChannelDialogOpen(true);
              }}
              title="New channel"
              type="button"
            >
              <Plus aria-hidden="true" className="size-3.5" />
            </button>
          </div>
          {channels.length ? (
            <ul className="flex flex-col gap-0.5">{channels.map(channelRow)}</ul>
          ) : (
            <button
              className="w-full rounded-lg border border-dashed border-border/70 px-2.5 py-2 text-left text-[11px] leading-relaxed text-muted-foreground transition-colors hover:border-border hover:text-foreground"
              onClick={() => {
                setChannelError("");
                setChannelDialogOpen(true);
              }}
              type="button"
            >
              Talk to several agents at once, or ping one with @name.
            </button>
          )}
        </section>

        {featured.length > 0 ? (
          <div className="mb-1 flex flex-wrap justify-center gap-1 px-1">
            {featured.map((agent) => (
              <ContextMenu key={agent.id}>
                <ContextMenuTrigger className="block">
                  <button
                    className={cn(
                      "flex w-24 flex-col items-center gap-1.5 rounded-xl px-2 py-2.5 outline-none transition-colors duration-150 hover:bg-sidebar-accent focus-visible:bg-sidebar-accent",
                      activeId === agent.id && "bg-secondary",
                      draggingAgent === agent.id && "opacity-45",
                    )}
                    draggable
                    onDragEnd={() => setDraggingAgent(null)}
                    onDragStart={(event) => dragAgent(event, agent)}
                    onClick={() => void select(agent)}
                    type="button"
                  >
                    <AgentAvatar agent={agent} size={52} />
                    <span className="w-full truncate text-center text-[11px] font-medium text-foreground">
                      {agent.name}
                    </span>
                    <span className="w-full truncate rounded-md bg-secondary px-1 py-px text-center text-[9px] text-muted-foreground">
                      {agent.role}
                    </span>
                  </button>
                </ContextMenuTrigger>
                {agentMenu(agent)}
              </ContextMenu>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div aria-label="Loading agents" className="flex flex-col gap-1 px-1">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div
                className="h-12 animate-pulse rounded-lg bg-sidebar-accent"
                key={item}
              />
            ))}
          </div>
        ) : loadError && agents.length === 0 ? (
          <div
            className="flex flex-col items-center gap-2 px-3 py-8 text-center"
            role="alert"
          >
            <CircleAlert
              aria-hidden="true"
              className="size-5 text-destructive-foreground"
            />
            <p className="text-xs font-medium">Could not load agents</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {loadError}
            </p>
            <Button
              className="mt-1"
              onClick={() => {
                setLoadError("");
                setLoading(true);
                setRefreshKey((key) => key + 1);
              }}
              size="sm"
              variant="outline"
            >
              Try again
            </Button>
          </div>
        ) : agents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <Sparkles aria-hidden="true" className="size-5 text-muted-foreground/70" />
            <p className="text-xs font-medium">No agents yet</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Build a small crew from a suggestion or make your own.
            </p>
            <Button
              className="mt-1"
              onClick={() => router.push("/app/agents")}
              size="sm"
              variant="outline"
            >
              Get started
            </Button>
          </div>
        ) : sections.length === 0 &&
          folderSections.length === 0 &&
          featured.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            {tab === "unread" ? "Nothing unread. Nice." : "No agents found."}
          </p>
        ) : (
          <>
            {folderSections.map((section) => {
              const key = `folder:${section.folder.id}`;
              const open = !collapsed.has(key);
              return (
                <section
                  className={cn(
                    "mt-2 rounded-lg transition-colors first:mt-0",
                    dropTarget === key && "bg-info/10 ring-1 ring-info/40",
                  )}
                  key={key}
                  onDragLeave={() =>
                    setDropTarget((current) =>
                      current === key ? null : current,
                    )
                  }
                  onDragOver={(event) => {
                    if (!draggingAgent) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDropTarget(key);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDropTarget(null);
                    const agentId = agentIdFromDrop(event);
                    if (agentId) void moveAgentToFolder(agentId, section.folder.id);
                  }}
                >
                  <div className="flex items-center justify-between px-2 py-1">
                    <button
                      aria-expanded={open}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left text-[11px] font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => toggleGroup(key)}
                      type="button"
                    >
                      {open ? (
                        <FolderOpen aria-hidden="true" className="size-3.5 shrink-0" />
                      ) : (
                        <Folder aria-hidden="true" className="size-3.5 shrink-0" />
                      )}
                      <span className="truncate">{section.folder.name}</span>
                      <span className="rounded-full bg-secondary px-1.5 py-px text-[9px] tabular-nums text-muted-foreground/80">
                        {section.items.length}
                      </span>
                    </button>
                    <Menu>
                      <MenuTrigger
                        render={
                          <button
                            aria-label={`Actions for ${section.folder.name}`}
                            className="grid size-5 place-items-center rounded-md text-muted-foreground/70 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            type="button"
                          />
                        }
                      >
                        <MoreVertical aria-hidden="true" className="size-3.5" />
                      </MenuTrigger>
                      <MenuPopup align="end" className="w-44">
                        <MenuItem onClick={() => openFolderDialog(section.folder)}>
                          <Pencil aria-hidden="true" />
                          Rename folder
                        </MenuItem>
                        <MenuItem
                          onClick={() => {
                            setFolderDeleteTarget(section.folder);
                            setActionError("");
                          }}
                          variant="destructive"
                        >
                          <Trash2 aria-hidden="true" />
                          Delete folder
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  </div>
                  <div className="ag-collapse" data-open={open}>
                    <div className="ag-collapse-inner">
                      {section.items.length ? (
                        <ul className="flex flex-col gap-0.5">
                          {section.items.map((agent) => chatRow(agent))}
                        </ul>
                      ) : (
                        <p className="mx-2 my-1 rounded-md border border-dashed border-border/60 px-2 py-1.5 text-[10.5px] text-muted-foreground">
                          Drag an agent here to file it.
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
            {sections.map((section) => {
              const open = !collapsed.has(section.group.id);
              return (
                <section className="mt-2 first:mt-0" key={section.group.id}>
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {section.group.label}
                    </span>
                    <button
                      aria-expanded={open}
                      aria-label={`${open ? "Collapse" : "Expand"} ${section.group.label}`}
                      className="grid size-5 place-items-center rounded-md text-muted-foreground/70 outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => toggleGroup(section.group.id)}
                      type="button"
                    >
                      {open ? (
                        <FolderOpen aria-hidden="true" className="size-3.5" />
                      ) : (
                        <Folder aria-hidden="true" className="size-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="ag-collapse" data-open={open}>
                    <div className="ag-collapse-inner">
                      <ul className="flex flex-col gap-0.5">
                        {section.items.map((agent) => chatRow(agent))}
                      </ul>
                    </div>
                  </div>
                </section>
              );
            })}
          </>
        )}
      </SidebarContent>

      <SidebarFooter className="p-2 pt-0">
        {connection !== "online" ? (
          <div
            className={cn(
              "flex items-center gap-2 rounded-lg px-2.5 py-2",
              connection === "offline" ? "bg-info" : "bg-secondary",
            )}
            role="status"
          >
            {connection === "checking" ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 shrink-0 animate-spin text-muted-foreground"
              />
            ) : null}
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-[11.5px] font-medium",
                connection === "offline" ? "text-white" : "text-muted-foreground",
              )}
            >
              {CONNECTION_TEXT[connection]}
            </span>
            {connection === "offline" ? (
              <Button
                className="h-7 shrink-0 rounded-md bg-white px-2.5 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
                onClick={() => {
                  setConnection("checking");
                  setHealthAttempt((value) => value + 1);
                }}
                size="sm"
                type="button"
              >
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}
      </SidebarFooter>

      {/* Create agent */}
      <Dialog onOpenChange={setDialogOpen} open={dialogOpen}>
        <DialogPopup>
          <form onSubmit={submitAgent}>
            <DialogHeader>
              <DialogTitle>New agent</DialogTitle>
              <DialogDescription>
                Add a teammate to your workspace. They’ll get a generated avatar.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-3">
              <Input
                aria-label="Agent role"
                autoFocus
                onChange={(event) => setRole(event.target.value)}
                placeholder="Role (e.g. Frontend Engineer)"
                value={role}
              />
              <Input
                aria-label="Agent name"
                onChange={(event) => setName(event.target.value)}
                placeholder="Name (e.g. Taylor)"
                value={name}
              />
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button disabled={busy || !role.trim() || !name.trim()} type="submit">
                {busy ? "Creating…" : "Create agent"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Rename */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        open={renameTarget !== null}
      >
        <DialogPopup>
          <form onSubmit={submitRename}>
            <DialogHeader>
              <DialogTitle>Rename agent</DialogTitle>
              <DialogDescription>
                Update the role or name. The conversation stays with the agent.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-3">
              <Input
                aria-label="Agent role"
                autoFocus
                onChange={(event) => setRenameRole(event.target.value)}
                placeholder="Role"
                value={renameRole}
              />
              <Input
                aria-label="Agent name"
                onChange={(event) => setRenameName(event.target.value)}
                placeholder="Name"
                value={renameName}
              />
              {actionError ? (
                <p className="rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
                  {actionError}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setRenameTarget(null)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                disabled={actionBusy || !renameRole.trim() || !renameName.trim()}
                type="submit"
              >
                {actionBusy ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        open={deleteTarget !== null}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.name ?? "agent"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes the agent and its conversation. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? (
            <p className="mx-4 rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Keep agent
            </AlertDialogClose>
            <Button
              disabled={actionBusy}
              onClick={() => void confirmDelete()}
              size="sm"
              type="button"
              variant="destructive"
            >
              {actionBusy ? "Deleting…" : "Delete agent"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
      {/* Delete folder confirmation */}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setFolderDeleteTarget(null);
        }}
        open={folderDeleteTarget !== null}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {folderDeleteTarget?.name ?? "folder"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The folder disappears, but its agents stay in the workspace and
              return to their usual sections.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? (
            <p className="mx-4 rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Keep folder
            </AlertDialogClose>
            <Button
              disabled={actionBusy}
              onClick={() => void confirmDeleteFolder()}
              size="sm"
              type="button"
              variant="destructive"
            >
              {actionBusy ? "Deleting…" : "Delete folder"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Create / rename folder */}
      <Dialog
        onOpenChange={(open) => {
          setFolderDialogOpen(open);
          if (!open) {
            setFolderTarget(null);
            setFolderName("");
          }
        }}
        open={folderDialogOpen}
      >
        <DialogPopup>
          <form onSubmit={submitFolder}>
            <DialogHeader>
              <DialogTitle>
                {folderTarget ? "Rename folder" : "New folder"}
              </DialogTitle>
              <DialogDescription>
                Folders organize the agents sidebar. Drag any agent onto a
                folder to file it.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input
                aria-label="Folder name"
                autoFocus
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="Folder name (e.g. Product team)"
                value={folderName}
              />
              {actionError ? (
                <p className="mt-2 rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
                  {actionError}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setFolderDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                disabled={actionBusy || !folderName.trim()}
                type="submit"
              >
                {actionBusy
                  ? "Saving…"
                  : folderTarget
                    ? "Save folder"
                    : "Create folder"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      {/* Move agent to folder */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
        open={moveTarget !== null}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Move {moveTarget?.name ?? "agent"}</DialogTitle>
            <DialogDescription>
              Pick a folder, or leave the agent unfiled.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-1.5">
            <Button
              className="justify-start"
              onClick={() => {
                if (moveTarget) void moveAgentToFolder(moveTarget.id, null);
                setMoveTarget(null);
              }}
              type="button"
              variant={moveTarget?.folderId ? "outline" : "secondary"}
            >
              <Folder aria-hidden="true" />
              No folder
              {!moveTarget?.folderId ? (
                <Check aria-hidden="true" className="ms-auto" />
              ) : null}
            </Button>
            {folders.map((folder) => (
              <Button
                className="justify-start"
                key={folder.id}
                onClick={() => {
                  if (moveTarget) void moveAgentToFolder(moveTarget.id, folder.id);
                  setMoveTarget(null);
                }}
                type="button"
                variant={
                  moveTarget?.folderId === folder.id ? "secondary" : "outline"
                }
              >
                <FolderOpen aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-left">
                  {folder.name}
                </span>
                {moveTarget?.folderId === folder.id ? (
                  <Check aria-hidden="true" />
                ) : null}
              </Button>
            ))}
            <Button
              className="justify-start text-muted-foreground"
              onClick={() => {
                setMoveTarget(null);
                openFolderDialog();
              }}
              type="button"
              variant="ghost"
            >
              <FolderPlus aria-hidden="true" />
              New folder…
            </Button>
          </DialogPanel>
          <DialogFooter>
            <Button
              onClick={() => setMoveTarget(null)}
              type="button"
              variant="outline"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Create channel */}
      <Dialog
        onOpenChange={(open) => {
          setChannelDialogOpen(open);
          if (!open) {
            setChannelName("");
            setChannelAgentIds([]);
            setChannelError("");
          }
        }}
        open={channelDialogOpen}
      >
        <DialogPopup className="max-w-lg">
          <form onSubmit={submitChannel}>
            <DialogHeader>
              <DialogTitle>New channel</DialogTitle>
              <DialogDescription>
                A shared room for several agents. Everyone in the channel can
                answer, and @name pings just one of them.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-3">
              <Input
                aria-label="Channel name"
                autoFocus
                onChange={(event) => setChannelName(event.target.value)}
                placeholder="Channel name (e.g. Launch room)"
                value={channelName}
              />
              <div>
                <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                  Agents in this channel
                  <span className="ms-1.5 font-normal text-muted-foreground/70">
                    {channelAgentIds.length} selected
                  </span>
                </p>
                <div className="ag-scroll flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                  {agents.map((agent) => {
                    const checked = channelAgentIds.includes(agent.id);
                    return (
                      <label
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors",
                          checked
                            ? "border-info/40 bg-info/8"
                            : "border-border/60 bg-muted/20 hover:bg-muted/40",
                        )}
                        key={agent.id}
                      >
                        <input
                          checked={checked}
                          className="size-3.5 accent-[var(--accent)]"
                          onChange={() => toggleChannelAgent(agent.id)}
                          type="checkbox"
                        />
                        <AgentAvatar agent={agent} size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium">
                            {agent.name}
                          </span>
                          <span className="block truncate text-[10.5px] text-muted-foreground">
                            {agent.role}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
              {channelError ? (
                <p className="rounded-md border border-destructive/24 bg-destructive/8 px-2 py-1.5 text-[12px] text-destructive-foreground">
                  {channelError}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setChannelDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                disabled={
                  channelBusy ||
                  !channelName.trim() ||
                  channelAgentIds.length === 0
                }
                type="submit"
              >
                {channelBusy
                  ? "Creating…"
                  : channelAgentIds.length
                    ? `Create channel · ${channelAgentIds.length}`
                    : "Create channel"}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </Sidebar>
  );
}
