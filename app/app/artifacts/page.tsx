"use client";

import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CodeXml,
  Copy,
  FileText,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  ListFilter,
  MoreHorizontal,
  Palette,
  Pencil,
  Presentation,
  Search,
  Sheet,
  Sparkles,
  Star,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import {
  RadioGroupPrimitive,
  RadioPrimitive,
} from "@/components/ui/radio-group";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  createArtifact,
  createArtifactGroup,
  deleteArtifact,
  deleteArtifactGroup,
  fetchArtifact,
  fetchArtifacts,
  renameArtifactGroup,
  reorderArtifacts,
  updateArtifact,
  type ArtifactDetail,
} from "@/lib/artifacts";
import { getActiveWorkspace } from "@/lib/workspace";
import type { Artifact, ArtifactGroup, ArtifactKind } from "@/lib/types";

type Sort = "recent" | "name" | "kind";
type View = "grid" | "list";
/** "all" | "none" (ungrouped) | a group id. */
type GroupFilter = string;

const KINDS: Record<
  ArtifactKind,
  { label: string; singular: string; icon: LucideIcon; tint: string }
> = {
  doc: { label: "Docs", singular: "Doc", icon: FileText, tint: "var(--info)" },
  slides: {
    label: "Slides",
    singular: "Slides",
    icon: Presentation,
    tint: "color-mix(in oklab, var(--warning) 62%, var(--destructive))",
  },
  design: {
    label: "Design",
    singular: "Design",
    icon: Palette,
    tint: "color-mix(in oklab, var(--info) 52%, var(--destructive))",
  },
  code: {
    label: "Code",
    singular: "Code",
    icon: CodeXml,
    tint: "var(--success)",
  },
  sheet: {
    label: "Sheets",
    singular: "Sheet",
    icon: Table2,
    tint: "var(--info)",
  },
  file: {
    label: "Files",
    singular: "File",
    icon: Sheet,
    tint: "var(--muted-foreground)",
  },
};

const KIND_ORDER: ArtifactKind[] = [
  "doc",
  "slides",
  "design",
  "code",
  "sheet",
  "file",
];

const SHIMMER =
  "animate-skeleton bg-[linear-gradient(90deg,var(--muted)_25%,var(--accent)_37%,var(--muted)_63%)] bg-[length:200%_100%] motion-reduce:animate-none";

const SORTS: { key: Sort; label: string }[] = [
  { key: "recent", label: "Last updated" },
  { key: "name", label: "Name" },
  { key: "kind", label: "Type" },
];

const VIEW_KEY = "koda-artifacts-view";

const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function dayIndex(iso: string) {
  return Math.floor(new Date(iso).getTime() / 86400000);
}

/** `now` is null during prerender/hydration so no unstable clock reads happen there. */
function fmtDate(iso: string, now: { day: number } | null) {
  const date = new Date(iso);
  if (now) {
    const d = dayIndex(iso);
    if (d === now.day) return "Today";
    if (d === now.day - 1) return "Yesterday";
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

function useEnterAnimation(deps: DependencyList, reduce: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const anim = el.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    return () => anim.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reduce]);
  return ref;
}

function KindChip({ kind, className }: { kind: ArtifactKind; className?: string }) {
  const Icon = KINDS[kind]?.icon ?? KINDS.file.icon;
  return (
    <span
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-md bg-muted",
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className="size-4"
        style={{ color: KINDS[kind]?.tint }}
      />
    </span>
  );
}

/** Quiet placeholder thumbnail; swap in a real render when you have one. */
function Thumb({ kind }: { kind: ArtifactKind }) {
  const Icon = KINDS[kind]?.icon ?? KINDS.file.icon;
  return (
    <div className="grid h-full w-full place-items-center bg-muted/60">
      <Icon
        aria-hidden="true"
        className="size-9 opacity-70"
        strokeWidth={1.25}
        style={{ color: KINDS[kind]?.tint }}
      />
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className={cn("h-36", SHIMMER)} />
      <div className="space-y-2 border-t p-3">
        <div className={cn("h-3.5 w-3/4 rounded", SHIMMER)} />
        <div className={cn("h-3 w-1/2 rounded", SHIMMER)} />
      </div>
    </div>
  );
}

function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 px-1 py-3">
      <div className={cn("size-8 rounded-md", SHIMMER)} />
      <div className={cn("h-3.5 flex-1 rounded", SHIMMER)} />
      <div className={cn("hidden h-3 w-24 rounded sm:block", SHIMMER)} />
    </div>
  );
}

export default function ArtifactsPage() {
  const [items, setItems] = useState<Artifact[]>([]);
  const [groups, setGroups] = useState<ArtifactGroup[]>([]);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [kinds, setKinds] = useState<ArtifactKind[]>([]);
  const [starredOnly, setStarredOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("recent");
  const [view, setView] = useState<View>("grid");
  const [loading, setLoading] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<ArtifactKind>("doc");
  const [newContent, setNewContent] = useState("");
  const [newBusy, setNewBusy] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupRenameId, setGroupRenameId] = useState<string | null>(null);
  const [groupRenameDraft, setGroupRenameDraft] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArtifactDetail | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [now, setNow] = useState<{ day: number; iso: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  /** Resolve the active workspace lazily; it can change while mounted. */
  const ws = useCallback(() => getActiveWorkspace(), []);

  const reload = useCallback(async () => {
    try {
      const data = await fetchArtifacts(ws());
      setItems(data.artifacts);
      setGroups(data.groups);
    } catch {
      // Keep the current list on failure; the toast already said why.
    } finally {
      setLoading(false);
    }
  }, [ws]);

  // Clock is read only after mount: prerender and hydration stay deterministic.
  useEffect(() => {
    const d = new Date();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow({
      day: Math.floor(d.getTime() / 86400000),
      iso: d.toISOString().slice(0, 10),
    });
    void reload();
  }, [reload]);

  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === "grid" || v === "list") {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setView(v);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {}
  }, [view]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    if (!openId) return;
    let cancelled = false;
    fetchArtifact(openId)
      .then((data) => {
        if (!cancelled) setDetail(data.artifact);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [openId]);

  /** Content is fetched per open; the loading state is derived from it. */
  const detailLoading = Boolean(openId) && detail?.id !== openId;

  function openArtifact(id: string) {
    setDetail(null);
    setOpenId(id);
  }

  const api = useRef({
    setSearchOpen,
    setQuery,
    setRenamingId,
    setOpenId,
  });
  // eslint-disable-next-line react-hooks/refs
  api.current = { setSearchOpen, setQuery, setRenamingId, setOpenId };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        api.current.setSearchOpen(true);
      } else if (e.key === "Escape") {
        api.current.setOpenId(null);
        api.current.setRenamingId(null);
        api.current.setQuery("");
        api.current.setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function createNew() {
    if (newBusy) return;
    const title = newTitle.trim();
    if (!title) return;
    setNewBusy(true);
    try {
      const data = await createArtifact({
        workspace: ws(),
        title,
        kind: newKind,
        content: newContent.trim() || undefined,
      });
      setNewTitle("");
      setNewContent("");
      setNewOpen(false);
      await reload();
      setFlash(data.artifact.id);
      toastManager.add({
        title: `“${data.artifact.title}” saved`,
        type: "success",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not save the artifact",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setNewBusy(false);
    }
  }

  async function addGroup() {
    if (groupBusy) return;
    const name = groupName.trim();
    if (!name) return;
    setGroupBusy(true);
    try {
      await createArtifactGroup(ws(), name);
      setGroupName("");
      setGroupOpen(false);
      await reload();
      toastManager.add({ title: `Group “${name}” created`, type: "success" });
    } catch (cause) {
      toastManager.add({
        title: "Could not create the group",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setGroupBusy(false);
    }
  }

  async function commitGroupRename() {
    const id = groupRenameId;
    const name = groupRenameDraft.trim();
    setGroupRenameId(null);
    if (!id || !name) return;
    try {
      await renameArtifactGroup(id, name);
      await reload();
    } catch (cause) {
      toastManager.add({
        title: "Could not rename the group",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  async function removeGroup(group: ArtifactGroup) {
    try {
      const result = await deleteArtifactGroup(group.id);
      if (groupFilter === group.id) setGroupFilter("all");
      await reload();
      toastManager.add({
        title: `Deleted “${group.name}”`,
        description: result.deleted
          ? `${result.deleted} artifact${result.deleted === 1 ? "" : "s"} removed`
          : `${result.moved} moved to ungrouped`,
        type: "info",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not delete the group",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  async function toggleStar(a: Artifact) {
    const next = !a.starred;
    setItems((p) => p.map((x) => (x.id === a.id ? { ...x, starred: next } : x)));
    try {
      await updateArtifact(a.id, { starred: next });
    } catch {
      setItems((p) => p.map((x) => (x.id === a.id ? { ...x, starred: a.starred } : x)));
    }
  }

  async function duplicate(a: Artifact) {
    try {
      const detailData = await fetchArtifact(a.id).catch(() => null);
      await createArtifact({
        workspace: ws(),
        title: `${a.title} (copy)`,
        kind: a.kind,
        content: detailData?.artifact.content,
        groupId: a.groupId,
      });
      await reload();
      toastManager.add({ title: "Duplicated", type: "success" });
    } catch (cause) {
      toastManager.add({
        title: "Could not duplicate",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  function startRename(a: Artifact) {
    setRenamingId(a.id);
    setDraft(a.title);
  }

  async function commitRename() {
    if (!renamingId) return;
    const next = draft.trim();
    const id = renamingId;
    setRenamingId(null);
    if (!next) return;
    const before = items;
    setItems((p) => p.map((a) => (a.id === id ? { ...a, title: next } : a)));
    try {
      await updateArtifact(id, { title: next });
    } catch {
      setItems(before);
    }
  }

  async function moveToGroup(a: Artifact, groupId: string | null) {
    const before = items;
    setItems((p) =>
      p.map((x) =>
        x.id === a.id ? { ...x, groupId: groupId ?? undefined } : x,
      ),
    );
    try {
      await updateArtifact(a.id, { groupId });
    } catch {
      setItems(before);
    }
  }

  async function moveBy(a: Artifact, offset: -1 | 1) {
    const index = items.findIndex((x) => x.id === a.id);
    const swapWith = index + offset;
    if (index < 0 || swapWith < 0 || swapWith >= items.length) return;
    const next = [...items];
    [next[index], next[swapWith]] = [next[swapWith], next[index]];
    setItems(next);
    try {
      await reorderArtifacts(ws(), next.map((x) => x.id));
    } catch {
      setItems(items);
    }
  }

  async function remove(a: Artifact) {
    setOpenId(null);
    try {
      await deleteArtifact(a.id);
      const snapshot = a;
      await reload();
      toastManager.add({
        title: `Deleted “${a.title}”`,
        type: "info",
        actionProps: {
          children: (
            <span
          onClick={() => {
            void (async () => {
              try {
                await createArtifact({
                  workspace: ws(),
                  title: snapshot.title,
                  kind: snapshot.kind,
                  groupId: snapshot.groupId,
                });
                await reload();
                toastManager.add({ title: "Restored", type: "success" });
              } catch {
                toastManager.add({
                  title: "Could not restore the artifact",
                  type: "error",
                });
              }
            })();
          }}
            >
              Undo
            </span>
          ),
        },
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not delete",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  function clearFilters() {
    setQuery("");
    setKinds([]);
    setStarredOnly(false);
  }

  const q = query.trim().toLowerCase();
  const filtersActive = kinds.length > 0 || starredOnly;
  const kindsKey = [...kinds].sort().join(",");

  const visible = items
    .filter((a) =>
      groupFilter === "all"
        ? true
        : groupFilter === "none"
          ? !a.groupId
          : a.groupId === groupFilter,
    )
    .filter((a) => (kinds.length ? kinds.includes(a.kind) : true))
    .filter((a) => (starredOnly ? a.starred : true))
    .filter((a) =>
      q
        ? a.title.toLowerCase().includes(q) ||
          (KINDS[a.kind]?.label ?? "Files").toLowerCase().includes(q)
        : true,
    )
    .sort((a, b) => {
      if (sort === "name") return a.title.localeCompare(b.title);
      if (sort === "kind")
        return (
          (KINDS[a.kind]?.label ?? "").localeCompare(KINDS[b.kind]?.label ?? "") ||
          a.title.localeCompare(b.title)
        );
      return dayIndex(b.updatedAt) - dayIndex(a.updatedAt);
    });

  const starredCount = items.filter((a) => a.starred).length;
  const opened = items.find((a) => a.id === openId) ?? null;
  const enterRef = useEnterAnimation(
    [groupFilter, view, sort, kindsKey, starredOnly, loading],
    reduce,
  );

  function starButton(a: Artifact) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={a.starred ? "Unstar" : "Star"}
        onClick={() => void toggleStar(a)}
        className="size-7 text-muted-foreground hover:text-foreground"
      >
        <Star
          aria-hidden="true"
          className={cn("size-3.5", a.starred && "fill-warning text-warning")}
        />
      </Button>
    );
  }

  function rowMenu(a: Artifact) {
    return (
      <Menu>
        <MenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Options for ${a.title}`}
              className="size-7 text-muted-foreground hover:text-foreground"
            />
          }
        >
          <MoreHorizontal aria-hidden="true" className="size-4" />
        </MenuTrigger>
        <MenuPopup align="end" className="w-48">
          <MenuItem onClick={() => startRename(a)}>
            <Pencil aria-hidden="true" />
            Rename
          </MenuItem>
          <MenuItem onClick={() => void duplicate(a)}>
            <Copy aria-hidden="true" />
            Duplicate
          </MenuItem>
          <MenuItem onClick={() => void toggleStar(a)}>
            <Star aria-hidden="true" />
            {a.starred ? "Unstar" : "Star"}
          </MenuItem>
          <MenuSub>
            <MenuSubTrigger>
              <FolderPlus aria-hidden="true" />
              Move to group
            </MenuSubTrigger>
            <MenuSubPopup className="w-44">
              <MenuItem onClick={() => void moveToGroup(a, null)}>
                <FolderOpen aria-hidden="true" />
                Ungrouped
                {!a.groupId ? (
                  <Check
                    aria-hidden="true"
                    className="ms-auto size-3.5 text-info-foreground"
                  />
                ) : null}
              </MenuItem>
              {groups.map((group) => (
                <MenuItem
                  key={group.id}
                  onClick={() => void moveToGroup(a, group.id)}
                >
                  <FolderOpen aria-hidden="true" />
                  <span className="min-w-0 truncate">{group.name}</span>
                  {a.groupId === group.id ? (
                    <Check
                      aria-hidden="true"
                      className="ms-auto size-3.5 text-info-foreground"
                    />
                  ) : null}
                </MenuItem>
              ))}
            </MenuSubPopup>
          </MenuSub>
          <MenuSeparator />
          <MenuItem onClick={() => void moveBy(a, -1)}>
            <ArrowUp aria-hidden="true" />
            Move up
          </MenuItem>
          <MenuItem onClick={() => void moveBy(a, 1)}>
            <ArrowDown aria-hidden="true" />
            Move down
          </MenuItem>
          <MenuSeparator />
          <MenuItem variant="destructive" onClick={() => void remove(a)}>
            <Trash2 aria-hidden="true" />
            Delete
          </MenuItem>
        </MenuPopup>
      </Menu>
    );
  }

  function titleNode(a: Artifact) {
    if (renamingId === a.id) {
      return (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commitRename()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void commitRename();
            if (e.key === "Escape") setRenamingId(null);
          }}
          aria-label="Rename artifact"
          className="w-full border-b border-info-foreground/60 bg-transparent text-[14px] text-foreground outline-none"
        />
      );
    }
    return (
      <button
        type="button"
        onClick={() => openArtifact(a.id)}
        className={cn(
          "block w-full truncate rounded-sm text-left text-[14px] font-medium text-foreground underline decoration-transparent underline-offset-4 transition-colors",
          focusRing,
          "hover:decoration-current",
        )}
      >
        {a.title}
      </button>
    );
  }

  const iconBtn = "text-muted-foreground hover:text-foreground";

  const sourceLabel = (a: Artifact) => {
    if (!a.source) return "you";
    if (a.source.type === "agent") return a.source.name ?? "an agent";
    if (a.source.type === "chat") return "a chat";
    return "you";
  };

  return (
    <div
      className={cn(
        "h-dvh bg-background text-foreground [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]",
        openId ? "overflow-hidden" : "overflow-y-auto",
      )}
    >
      <div className="mx-auto w-full max-w-6xl px-6 pb-16 pt-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              Artifacts
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {items.length === 1 ? "1 artifact" : `${items.length} artifacts`}
              {starredCount ? `, ${starredCount} starred` : ""}.
              {groups.length ? ` ${groups.length} group${groups.length === 1 ? "" : "s"}.` : ""}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Popover open={groupOpen} onOpenChange={setGroupOpen}>
              <PopoverTrigger
                render={
                  <Button type="button" variant="outline" className="gap-1.5 text-[13px]">
                    <FolderPlus aria-hidden="true" className="size-3.5" />
                    Group
                  </Button>
                }
              />
              <PopoverPopup className="w-64 p-2">
                <p className="px-1.5 pb-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
                  New group
                </p>
                <Input
                  aria-label="Group name"
                  autoFocus
                  onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void addGroup();
                  }}
                  placeholder="Group name"
                  value={groupName}
                />
                <Button
                  className="mt-2 w-full text-[13px]"
                  loading={groupBusy}
                  onClick={() => void addGroup()}
                  size="sm"
                  type="button"
                >
                  Create group
                </Button>
              </PopoverPopup>
            </Popover>

            <Popover open={newOpen} onOpenChange={setNewOpen}>
              <PopoverTrigger
                render={
                  <Button type="button" className="gap-1.5 text-[13px]">
                    <Sparkles aria-hidden="true" className="size-3.5" />
                    New artifact
                  </Button>
                }
              />
              <PopoverPopup align="end" className="w-80 p-2.5">
                <p className="px-1 pb-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
                  New artifact
                </p>
                <Input
                  aria-label="Artifact title"
                  autoFocus
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Title"
                  value={newTitle}
                />
                <div className="mt-2 flex flex-wrap gap-1">
                  {KIND_ORDER.map((k) => {
                    const Icon = KINDS[k].icon;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setNewKind(k)}
                        aria-pressed={newKind === k}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11.5px] transition-colors",
                          focusRing,
                          newKind === k
                            ? "border-ring bg-accent text-foreground"
                            : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon
                          aria-hidden="true"
                          className="size-3"
                          style={{ color: KINDS[k].tint }}
                        />
                        {KINDS[k].singular}
                      </button>
                    );
                  })}
                </div>
                <Textarea
                  aria-label="Artifact content"
                  className="mt-2"
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Content (docs, notes, code, data…)"
                  rows={5}
                  value={newContent}
                />
                <Button
                  className="mt-2 w-full text-[13px]"
                  loading={newBusy}
                  onClick={() => void createNew()}
                  size="sm"
                  type="button"
                >
                  Save artifact
                </Button>
              </PopoverPopup>
            </Popover>
          </div>
        </header>

        {/* Groups bar */}
        <div className="mt-6 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGroupFilter("all")}
            aria-pressed={groupFilter === "all"}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[12px] transition-colors",
              focusRing,
              groupFilter === "all"
                ? "border-ring bg-accent text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            All
            <span className="ml-1.5 text-[10.5px] tabular-nums text-muted-foreground/70">
              {items.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setGroupFilter("none")}
            aria-pressed={groupFilter === "none"}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[12px] transition-colors",
              focusRing,
              groupFilter === "none"
                ? "border-ring bg-accent text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            Ungrouped
            <span className="ml-1.5 text-[10.5px] tabular-nums text-muted-foreground/70">
              {items.filter((a) => !a.groupId).length}
            </span>
          </button>
          {groups.map((group) => {
            const count = items.filter((a) => a.groupId === group.id).length;
            const renaming = groupRenameId === group.id;
            return (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors",
                  groupFilter === group.id
                    ? "border-ring bg-accent text-foreground"
                    : "border-border text-muted-foreground",
                )}
                key={group.id}
              >
                {renaming ? (
                  <input
                    autoFocus
                    value={groupRenameDraft}
                    onChange={(e) => setGroupRenameDraft(e.target.value)}
                    onBlur={() => void commitGroupRename()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void commitGroupRename();
                      if (e.key === "Escape") setGroupRenameId(null);
                    }}
                    aria-label="Rename group"
                    className="w-24 bg-transparent text-[12px] outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setGroupFilter(group.id)}
                    className={cn("rounded-full outline-none", focusRing)}
                  >
                    {group.name}
                    <span className="ml-1.5 text-[10.5px] tabular-nums text-muted-foreground/70">
                      {count}
                    </span>
                  </button>
                )}
                <Menu>
                  <MenuTrigger
                    render={
                      <button
                        type="button"
                        aria-label={`Options for ${group.name}`}
                        className={cn(
                          "grid size-4 place-items-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground",
                          focusRing,
                        )}
                      />
                    }
                  >
                    <MoreHorizontal aria-hidden="true" className="size-3" />
                  </MenuTrigger>
                  <MenuPopup align="end" className="w-40">
                    <MenuItem
                      onClick={() => {
                        setGroupRenameId(group.id);
                        setGroupRenameDraft(group.name);
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      Rename
                    </MenuItem>
                    <MenuItem
                      variant="destructive"
                      onClick={() => void removeGroup(group)}
                    >
                      <Trash2 aria-hidden="true" />
                      Delete
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              </span>
            );
          })}
        </div>

        {/* Toolbar */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <SegmentedControl
            aria-label="Artifact scope"
            render={
              <RadioGroupPrimitive
                value={sort}
                onValueChange={(v) => setSort(v as Sort)}
              />
            }
          >
            {SORTS.map((s) => (
              <SegmentedControlItem
                key={s.key}
                className="grow"
                render={<RadioPrimitive.Root value={s.key} />}
              >
                {s.label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>

          <div className="ml-auto flex items-center gap-1">
            {searchOpen ? (
              <div className="flex h-8 w-56 items-center gap-2 rounded-lg border bg-card px-2.5 focus-within:border-ring/50">
                <Search
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search artifacts"
                  aria-label="Search artifacts"
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
                />
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSearchOpen(false);
                  }}
                  aria-label="Close search"
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground",
                    focusRing,
                  )}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Search artifacts"
                title="Search (/)"
                onClick={() => setSearchOpen(true)}
                className={iconBtn}
              >
                <Search aria-hidden="true" />
              </Button>
            )}

            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Filter artifacts"
                    className={cn("relative", iconBtn)}
                  />
                }
              >
                <ListFilter aria-hidden="true" />
                {filtersActive && (
                  <span className="absolute right-1 top-1 size-1.5 rounded-full bg-info-foreground ring-2 ring-background" />
                )}
              </PopoverTrigger>
              <PopoverPopup className="flex w-56 flex-col gap-0.5 p-1.5">
                <p className="px-2 pb-1 pt-1 text-xs text-muted-foreground">
                  Type
                </p>
                {KIND_ORDER.map((k) => {
                  const Icon = KINDS[k].icon;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() =>
                        setKinds((p) =>
                          p.includes(k) ? p.filter((x) => x !== k) : [...p, k],
                        )
                      }
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-accent",
                        focusRing,
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className="size-3.5"
                        style={{ color: KINDS[k].tint }}
                      />
                      <span className="flex-1">{KINDS[k].label}</span>
                      {kinds.includes(k) && (
                        <Check
                          aria-hidden="true"
                          className="size-3.5 text-info-foreground"
                        />
                      )}
                    </button>
                  );
                })}
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => setStarredOnly((s) => !s)}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-accent",
                    focusRing,
                  )}
                >
                  <Star aria-hidden="true" className="size-3.5 text-warning" />
                  <span className="flex-1">Starred only</span>
                  {starredOnly && (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 text-info-foreground"
                    />
                  )}
                </button>
                {filtersActive && (
                  <>
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      onClick={clearFilters}
                      className={cn(
                        "rounded-md px-2 py-1.5 text-left text-[13px] text-info-foreground transition-colors hover:bg-accent",
                        focusRing,
                      )}
                    >
                      Clear filters
                    </button>
                  </>
                )}
              </PopoverPopup>
            </Popover>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={
                view === "grid" ? "Switch to list view" : "Switch to grid view"
              }
              onClick={() => setView((v) => (v === "grid" ? "list" : "grid"))}
              className={iconBtn}
            >
              {view === "grid" ? (
                <List aria-hidden="true" />
              ) : (
                <LayoutGrid aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Collection */}
        <section className="mt-6" aria-busy={loading}>
          <div ref={enterRef}>
            {loading ? (
              view === "grid" ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }, (_, i) => (
                    <SkeletonCard key={i} />
                  ))}
                </div>
              ) : (
                <div className="divide-y border-y">
                  {Array.from({ length: 6 }, (_, i) => (
                    <SkeletonRow key={i} />
                  ))}
                </div>
              )
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-20 text-center">
                <p className="text-[14px] font-medium">
                  {q || filtersActive
                    ? "Nothing matches these filters"
                    : groupFilter !== "all"
                      ? "Nothing in this group yet"
                      : "No artifacts here yet"}
                </p>
                <p className="max-w-xs text-[13px] text-muted-foreground">
                  {q || filtersActive
                    ? "Try a different search or clear the filters."
                    : "Ask a chat or agent to push its work here, or create one yourself."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    q || filtersActive ? clearFilters() : setNewOpen(true)
                  }
                >
                  {q || filtersActive ? "Clear filters" : "New artifact"}
                </Button>
              </div>
            ) : view === "grid" ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visible.map((a) => (
                  <article
                    key={a.id}
                    className={cn(
                      "group relative overflow-hidden rounded-xl border bg-card transition-colors focus-within:border-ring/50 hover:border-ring/40",
                      flash === a.id && "ring-1 ring-info-foreground/60",
                    )}
                  >
                    <div className="h-36 w-full">
                      <button
                        type="button"
                        onClick={() => openArtifact(a.id)}
                        aria-label={`Open ${a.title}`}
                        className={cn("block h-full w-full", focusRing)}
                      >
                        <Thumb kind={a.kind} />
                      </button>
                    </div>

                    <div className="absolute right-2 top-2 flex items-center gap-0.5 rounded-lg bg-card/90 p-0.5 opacity-0 shadow-sm ring-1 ring-border backdrop-blur transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100">
                        {starButton(a)}
                        {rowMenu(a)}
                      </div>

                    {a.starred && (
                      <Star
                        aria-label="Starred"
                        className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 fill-warning text-warning"
                      />
                    )}

                    {a.groupId ? (
                      <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full border border-border/70 bg-card/80 px-1.5 py-px text-[9px] font-medium text-muted-foreground backdrop-blur">
                        {groups.find((g) => g.id === a.groupId)?.name ?? "group"}
                      </span>
                    ) : null}

                    <div className="border-t p-3">
                      {titleNode(a)}
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate">
                          {KINDS[a.kind]?.singular ?? "File"} · {sourceLabel(a)}
                        </span>
                        <span className="shrink-0">{fmtDate(a.updatedAt, now)}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="divide-y border-y">
                {visible.map((a) => (
                  <div
                    key={a.id}
                    className={cn(
                      "group flex items-center gap-3 px-1 py-2.5 transition-colors duration-150 hover:bg-accent/40",
                      flash === a.id && "bg-accent/60",
                    )}
                  >
                    <KindChip kind={a.kind} />
                    <div className="min-w-0 flex-1">
                      {titleNode(a)}
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {a.groupId
                          ? groups.find((g) => g.id === a.groupId)?.name ?? "group"
                          : "ungrouped"}
                      </span>
                    </div>
                    <span className="hidden w-24 shrink-0 truncate text-xs text-muted-foreground lg:block">
                      {sourceLabel(a)}
                    </span>
                    <span className="hidden w-16 shrink-0 text-xs text-muted-foreground sm:block">
                      {KINDS[a.kind]?.singular ?? "File"}
                    </span>
                    <span className="hidden w-20 shrink-0 text-xs text-muted-foreground sm:block">
                      {fmtDate(a.updatedAt, now)}
                    </span>
                    {starButton(a)}
                    {rowMenu(a)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Detail */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) setOpenId(null);
        }}
        open={Boolean(opened)}
      >
        {opened ? (
          <DialogPopup className="flex max-h-[86dvh] w-full max-w-xl flex-col overflow-hidden p-0">
            <div className="h-36 w-full shrink-0">
              <Thumb kind={opened.kind} />
            </div>
            <div className="border-t p-5">
              <DialogTitle className="font-serif text-xl font-semibold tracking-tight">
                {detail?.title ?? opened.title}
              </DialogTitle>
              <dl className="mt-4 grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
                {(
                  [
                    ["Type", KINDS[opened.kind]?.singular ?? "File"],
                    [
                      "Group",
                      opened.groupId
                        ? groups.find((g) => g.id === opened.groupId)?.name ?? "—"
                        : "Ungrouped",
                    ],
                    ["From", sourceLabel(opened)],
                    ["Updated", fmtDate(opened.updatedAt, now)],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 truncate">{value}</dd>
                  </div>
                ))}
              </dl>
              {detailLoading ? (
                <p className="mt-5 text-[13px] text-muted-foreground">Loading content…</p>
              ) : detail?.content ? (
                <div className="mt-4 overflow-y-auto rounded-xl border border-border/60 bg-muted/25">
                  <pre className="max-h-64 overflow-auto p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-foreground">
                    {detail.content}
                  </pre>
                </div>
              ) : (
                <p className="mt-5 text-[13px] text-muted-foreground">
                  No stored content — this artifact is a placeholder.
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void duplicate(opened)}
                  className="gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
                >
                  <Copy aria-hidden="true" className="size-3.5" />
                  Duplicate
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void remove(opened)}
                  className="gap-1.5 text-[13px] text-destructive-foreground hover:bg-destructive/10"
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  Delete
                </Button>
                <Button
                  type="button"
                  autoFocus
                  onClick={() => setOpenId(null)}
                  className="text-[13px]"
                >
                  Close
                </Button>
              </div>
            </div>
          </DialogPopup>
        ) : null}
      </Dialog>
    </div>
  );
}
