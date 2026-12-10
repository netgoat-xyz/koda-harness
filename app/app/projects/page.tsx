"use client";

import {
  ArrowUpRight,
  FolderKanban,
  FolderPlus,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { Reorder, useDragControls } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageShell } from "@/components/page-shell";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { toastManager } from "@/components/ui/toast";
import { apiRequest } from "@/lib/api";
import {
  createProject,
  deleteProject,
  fetchProjects,
  reorderProjects,
  type ProjectWithChats,
} from "@/lib/projects";
import { getActiveWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const RECENT_LIMIT = 4;

const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function shortDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function ProjectRow({
  project,
  onRename,
  onDelete,
}: {
  project: ProjectWithChats;
  onRename: (id: string, name: string) => void;
  onDelete: (project: ProjectWithChats) => void;
}) {
  const controls = useDragControls();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(project.name);

  const recent = [...project.chats]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, RECENT_LIMIT);
  const hidden = project.chats.length - recent.length;
  const updated = recent[0]?.updatedAt;

  return (
    <Reorder.Item
      as="li"
      className="grid gap-4 py-7 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10"
      dragListener={false}
      dragControls={controls}
      value={project}
    >
      <div className="min-w-0">
        <div className="flex items-start gap-1">
          <button
            aria-label={`Reorder ${project.name}`}
            className={cn(
              "-ml-1.5 mt-1 hidden cursor-grab touch-none rounded p-0.5 text-muted-foreground/50 transition-colors hover:text-foreground active:cursor-grabbing md:block",
              focusRing,
            )}
            onPointerDown={(event) => {
              event.preventDefault();
              controls.start(event);
            }}
            type="button"
          >
            <GripVertical aria-hidden="true" className="size-3.5" />
          </button>
          {renaming ? (
            <input
              aria-label="Rename project"
              autoFocus
              className="w-full border-b border-info-foreground/60 bg-transparent font-serif text-xl font-semibold tracking-tight outline-none"
              onBlur={() => {
                const next = draft.trim();
                if (next && next !== project.name) onRename(project.id, next);
                setRenaming(false);
              }}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  setDraft(project.name);
                  setRenaming(false);
                }
              }}
              value={draft}
            />
          ) : (
            <h2 className="font-serif text-xl font-semibold leading-snug tracking-tight">
              <Link
                className={`group inline-flex max-w-full items-start gap-1.5 rounded-sm ${focusRing}`}
                href={`/app/projects/${project.id}`}
              >
                <span className="break-words underline decoration-transparent decoration-1 underline-offset-4 transition-colors duration-150 group-hover:decoration-current">
                  {project.name}
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="mt-1.5 size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground motion-reduce:transition-none"
                />
              </Link>
            </h2>
          )}
          <span className="relative ml-auto shrink-0">
            <RowMenu
              onDelete={() => onDelete(project)}
              onRename={() => {
                setDraft(project.name);
                setRenaming(true);
              }}
              project={project}
            />
          </span>
        </div>
        <div className="mt-2">
          <Badge size="sm" variant="secondary">
            {project.workspace}
          </Badge>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {count(project.chats.length, "chat", "chats")}
          {updated ? (
            <>
              <br />
              Updated <time dateTime={updated}>{shortDate(updated)}</time>
            </>
          ) : null}
        </p>
      </div>

      <div className="min-w-0">
        {recent.length ? (
          <>
            <ul className="-mx-3 flex flex-col">
              {recent.map((chat) => (
                <li key={chat.id}>
                  <Link
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 transition-colors duration-150 hover:bg-accent/50 ${focusRing}`}
                    href={`/app/chat/${chat.slug}`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-6 shrink-0 text-center text-base leading-none"
                    >
                      {chat.emoji}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {chat.title}
                    </span>
                    <time
                      className="shrink-0 text-xs tabular-nums text-muted-foreground"
                      dateTime={chat.updatedAt}
                    >
                      {shortDate(chat.updatedAt)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
            {hidden > 0 ? (
              <Button
                className="-ml-2 mt-1"
                render={<Link href={`/app/projects/${project.id}`} />}
                size="sm"
                variant="ghost"
              >
                {`See ${hidden} more ${hidden === 1 ? "chat" : "chats"}`}
              </Button>
            ) : null}
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed px-4 py-4">
            <p className="text-sm text-muted-foreground">
              Nothing here yet. Start a chat to begin this project.
            </p>
            <Button
              render={<Link href={`/app/projects/${project.id}`} />}
              size="sm"
              variant="outline"
            >
              Open project
            </Button>
          </div>
        )}
      </div>
    </Reorder.Item>
  );
}

function RowMenu({
  project,
  onRename,
  onDelete,
}: {
  project: ProjectWithChats;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            aria-label={`Options for ${project.name}`}
            className={cn(
              "grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground",
              focusRing,
            )}
            type="button"
          />
        }
      >
        <MoreHorizontal aria-hidden="true" className="size-3.5" />
      </MenuTrigger>
      <MenuPopup align="end" className="w-40">
        <MenuItem onClick={onRename}>
          <Pencil aria-hidden="true" />
          Rename
        </MenuItem>
        <MenuItem variant="destructive" onClick={onDelete}>
          <Trash2 aria-hidden="true" />
          Delete
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectWithChats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithChats | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reload = useCallback(async () => {
    const workspace = getActiveWorkspace();
    try {
      const data = await fetchProjects(workspace);
      setProjects(data.projects);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load projects",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  const totalChats = projects.reduce(
    (sum, project) => sum + project.chats.length,
    0,
  );
  const workspace = projects[0]?.workspace ?? getActiveWorkspace();

  async function submitCreate() {
    if (creating) return;
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      await createProject({ name, workspace: getActiveWorkspace() });
      setNewName("");
      setCreateOpen(false);
      await reload();
      toastManager.add({
        title: "Project created",
        description: `“${name}” is ready for chats.`,
        type: "success",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not create the project",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setCreating(false);
    }
  }

  async function submitDelete() {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      await deleteProject(target.id);
      setDeleteTarget(null);
      await reload();
      toastManager.add({
        title: "Project deleted",
        description: `“${target.name}” is gone. Its chats moved out of the project.`,
        type: "info",
      });
    } catch (cause) {
      toastManager.add({
        title: "Could not delete the project",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setDeleting(false);
    }
  }

  async function renameProject(id: string, name: string) {
    try {
      await apiRequest(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      await reload();
    } catch (cause) {
      toastManager.add({
        title: "Could not rename the project",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  /** Drag-to-reorder: persist the new order once the drop settles. */
  function handleReorder(next: ProjectWithChats[]) {
    if (next.map((p) => p.id).join() === projects.map((p) => p.id).join()) return;
    setProjects(next);
    void reorderProjects(getActiveWorkspace(), next.map((p) => p.id)).catch(
      () => {
        toastManager.add({
          title: "Could not save the order",
          description: "The list will revert on reload.",
          type: "error",
        });
      },
    );
  }

  return (
    <PageShell className="max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Projects
          </h1>
          {!loading && projects.length ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {count(projects.length, "project", "projects")} holding{" "}
              {count(totalChats, "chat", "chats")}
              {workspace ? ` in ${workspace}` : ""}. Drag to reorder.
            </p>
          ) : null}
        </div>
        <Button
          className="gap-1.5 text-[13px]"
          onClick={() => setCreateOpen(true)}
          type="button"
        >
          <FolderPlus aria-hidden="true" className="size-3.5" />
          New project
        </Button>
      </header>

      {error ? (
        <p
          className="mt-5 rounded-xl border border-destructive/24 bg-destructive/8 px-4 py-3 text-[13px] text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <div
          aria-label="Loading projects"
          className="mt-8 divide-y border-y"
          role="status"
        >
          {[0, 1, 2].map((item) => (
            <div
              className="grid gap-4 py-7 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-10"
              key={item}
            >
              <div className="flex flex-col gap-2.5">
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-24" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full rounded-lg" />
                <Skeleton className="h-8 w-4/5 rounded-lg" />
                <Skeleton className="h-8 w-3/5 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <Empty className="mt-8 rounded-2xl border border-dashed py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderKanban aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No projects yet</EmptyTitle>
            <EmptyDescription>
              Group related chats under one project, or start a chat and move
              it in later.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex gap-2">
            <Button onClick={() => setCreateOpen(true)} size="sm">
              New project
            </Button>
            <Button render={<Link href="/app" />} size="sm" variant="ghost">
              Start a chat
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Reorder.Group
          axis="y"
          className="u-enter mt-8 divide-y border-y"
          as="ol"
          onReorder={handleReorder}
          values={projects}
        >
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              onDelete={setDeleteTarget}
              project={project}
              onRename={(id, name) => void renameProject(id, name)}
            />
          ))}
        </Reorder.Group>
      )}

      <Dialog onOpenChange={setCreateOpen} open={createOpen}>
        <DialogPopup>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitCreate();
            }}
          >
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription>
                Projects hold related chats. You can drag them into any order.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="project-name">Name</FieldLabel>
                <Input
                  autoFocus
                  id="project-name"
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Project name"
                  value={newName}
                />
              </Field>
            </DialogPanel>
            <DialogFooter>
              <Button onClick={() => setCreateOpen(false)} type="button" variant="ghost">
                Cancel
              </Button>
              <Button loading={creating} type="submit">
                Create project
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        open={Boolean(deleteTarget)}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete “{deleteTarget?.name ?? "project"}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The project is removed. Its{" "}
              {count(deleteTarget?.chats.length ?? 0, "chat", "chats")} stay in
              your workspace and simply leave the project.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Keep project
            </AlertDialogClose>
            <Button
              loading={deleting}
              onClick={() => void submitDelete()}
              size="sm"
              type="button"
              variant="destructive"
            >
              Delete project
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </PageShell>
  );
}
