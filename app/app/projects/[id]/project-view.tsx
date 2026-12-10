"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  FolderKanban,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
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
import { Input } from "@/components/ui/input";
import { PageShell } from "@/components/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { announce, CHATS_UPDATED } from "@/lib/app-events";
import { chatHref } from "@/lib/chat-route";
import type { ChatRecord, ChatSummary } from "@/lib/types";

type ProjectDetail = {
  id: string;
  name: string;
  workspace: string;
  chats: ChatSummary[];
};

export function ProjectView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ project: ProjectDetail }>(`/api/projects/${id}`)
      .then((data) => {
        if (!cancelled) {
          setProject(data.project);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : "Could not load project",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function renameProject() {
    if (!project || renaming) return;
    const name = renameDraft.trim();
    if (!name || name === project.name) {
      setRenameOpen(false);
      return;
    }
    setRenaming(true);
    setError("");
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      setProject({ ...project, name });
      setRenameOpen(false);
      announce(CHATS_UPDATED);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not rename project",
      );
    } finally {
      setRenaming(false);
    }
  }

  async function startChat() {
    if (!project || creating) return;
    setCreating(true);
    setError("");
    try {
      const data = await apiRequest<{ chat: ChatRecord }>("/api/chats", {
        method: "POST",
        body: JSON.stringify({
          title: "New Chat",
          projectId: project.id,
          workspace: project.workspace,
        }),
      });
      announce(CHATS_UPDATED);
      router.push(chatHref(data.chat.slug));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not start a chat",
      );
      setCreating(false);
    }
  }

  return (
    <PageShell className="max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex items-start gap-4">
          <span className="u-enter grid size-11 shrink-0 place-items-center rounded-2xl bg-foreground text-background shadow-lg">
            <FolderKanban aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
              Project space
            </p>
            <h1 className="mt-0.5 truncate font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              {project?.name ?? "Project"}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {project
                ? `Chats started here are part of ${project.name}. Normal chats stay outside projects.`
                : "Open a project to keep its conversations together."}
            </p>
          </div>
        </div>
        <div className="u-enter [animation-delay:80ms] flex flex-wrap items-center gap-2">
          <Button
            render={<Link href="/app/projects" />}
            size="sm"
            variant="ghost"
          >
            <ArrowLeft aria-hidden="true" />
            All projects
          </Button>
          <Button
            disabled={!project}
            onClick={() => {
              setRenameDraft(project?.name ?? "");
              setRenameOpen(true);
            }}
            size="icon-sm"
            variant="outline"
            aria-label="Rename project"
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            disabled={!project}
            loading={creating}
            onClick={() => void startChat()}
            size="sm"
          >
            <Plus aria-hidden="true" />
            New chat in project
          </Button>
        </div>
      </header>

      {error && (
        <p
          className="mt-5 rounded-xl border border-destructive/24 bg-destructive/8 px-4 py-3 text-[13px] text-destructive-foreground"
          role="alert"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-8 flex flex-col gap-3" aria-label="Loading project">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : project ? (
        <>
          <div className="u-enter mt-6 flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-sm/5">
            <span className="grid size-9 place-items-center rounded-xl bg-accent/50 text-foreground">
              <MessagesSquare aria-hidden="true" className="size-4" />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge size="sm" variant="secondary">
                {project.workspace}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {project.chats.length}{" "}
                {project.chats.length === 1 ? "chat" : "chats"}
              </span>
            </div>
            <span className="ms-auto font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
              Project id · {project.id.slice(-6)}
            </span>
          </div>

          {project.chats.length === 0 ? (
            <Empty className="u-enter mt-5 rounded-2xl border border-dashed bg-card/40 py-14">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageCircle aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No chats in this project yet</EmptyTitle>
                <EmptyDescription>
                  Start a chat here and it will stay attached to {project.name}.
                  Normal chats never enter a project automatically.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button loading={creating} onClick={() => void startChat()} size="sm">
                  <Plus aria-hidden="true" />
                  New chat in {project.name}
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <section className="u-enter mt-5 overflow-hidden rounded-2xl border bg-card shadow-sm/5">
              <div className="flex items-center gap-2 border-b px-4 py-3.5">
                <h2 className="text-sm font-semibold">Chats in this project</h2>
                <Badge className="ms-auto" size="sm" variant="secondary">
                  {project.chats.length}
                </Badge>
              </div>
              <ul className="divide-y divide-border">
                {project.chats.map((chat, index) => (
                  <li key={chat.id}>
                    <Link
                      className="group flex items-center gap-3.5 px-4 py-3 transition-colors duration-150 hover:bg-accent/35"
                      href={chatHref(chat.slug)}
                      style={
                        { "--enter-delay": `${Math.min(index, 6) * 40}ms` } as CSSProperties
                      }
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-background text-sm"
                      >
                        {chat.emoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                        {chat.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {new Date(chat.updatedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}

      <Dialog onOpenChange={setRenameOpen} open={renameOpen}>
        <DialogPopup>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void renameProject();
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename project</DialogTitle>
              <DialogDescription>
                Chats inside the project stay attached. Only the name changes.
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input
                autoFocus
                aria-label="Project name"
                onChange={(event) => setRenameDraft(event.target.value)}
                placeholder="Project name"
                value={renameDraft}
              />
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setRenameOpen(false)}
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button loading={renaming} type="submit">
                Save name
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </PageShell>
  );
}
