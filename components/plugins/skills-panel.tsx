"use client";

import {
  Boxes,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import type { SkillIndexEntry } from "@/lib/skills/types";
import { cn } from "@/lib/utils";
import { PluginIconTile, resolveSkillIcon } from "./plugin-icon";
import type { SkillData, SkillDraft } from "./use-plugin-data";

type GroupKey = "app" | "machine" | "builtin";
type SourceFilter = "all" | GroupKey;

type Editor = SkillDraft & { id?: string };

const GROUPS: Array<{
  key: GroupKey;
  title: string;
  hint: string;
  icon: LucideIcon;
}> = [
  {
    key: "app",
    title: "Workspace",
    hint: "Saved in Koda and shared with every agent.",
    icon: Boxes,
  },
  {
    key: "machine",
    title: "Installed on this machine",
    hint: "Read from the machine's skill folders.",
    icon: HardDrive,
  },
  {
    key: "builtin",
    title: "Built in",
    hint: "Ships with Koda and stays on.",
    icon: Sparkles,
  },
];

const SOURCE_OPTIONS: Array<{ label: string; value: SourceFilter }> = [
  { label: "All sources", value: "all" },
  { label: "Workspace", value: "app" },
  { label: "This machine", value: "machine" },
  { label: "Built in", value: "builtin" },
];

function emptyEditor(): Editor {
  return { name: "", description: "", instructions: "", enabled: true };
}

function groupFor(skill: SkillIndexEntry): GroupKey {
  if (skill.source === "app") return "app";
  if (skill.source === "builtin") return "builtin";
  return "machine";
}

function sourceLabel(skill: SkillIndexEntry) {
  if (skill.source === "builtin") return "built in";
  if (skill.source === "app") return "workspace";
  if (skill.source === "agent") return "agent";
  if (skill.source === "pack") return "pack";
  return "machine";
}

export function SkillsPanel({ data }: { data: SkillData }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorError, setEditorError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SkillIndexEntry | null>(
    null,
  );
  const fileInput = useRef<HTMLInputElement>(null);

  const skills = useMemo(
    () => data.payload?.skills ?? [],
    [data.payload],
  );
  const needle = query.trim().toLowerCase();
  const enabledCount = skills.filter((skill) => skill.enabled).length;

  const filtered = useMemo(() => {
    return skills.filter((skill) => {
      if (filter !== "all" && groupFor(skill) !== filter) return false;
      if (!needle) return true;
      return [skill.name, skill.description, sourceLabel(skill), skill.location]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(needle));
    });
  }, [filter, needle, skills]);

  const groups = GROUPS.map((group) => ({
    ...group,
    items: filtered.filter((skill) => groupFor(skill) === group.key),
  })).filter((group) => group.items.length > 0);

  function openCreate() {
    setEditor(emptyEditor());
    setEditorError("");
  }

  function openEdit(skill: SkillIndexEntry) {
    const appSkill = data.payload?.appSkills.find(
      (item) => item.id === skill.id,
    );
    if (!appSkill) return;
    setEditor({
      id: appSkill.id,
      name: appSkill.name,
      description: appSkill.description,
      instructions: appSkill.instructions,
      enabled: appSkill.enabled,
    });
    setEditorError("");
  }

  async function readSkillFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 80_000) {
      setEditorError("Skill files are limited to 80 KB.");
      return;
    }
    const text = await file.text().catch(() => "");
    if (!text.trim()) {
      setEditorError("That file was empty.");
      return;
    }
    setEditor((current) =>
      current
        ? { ...current, instructions: text }
        : { ...emptyEditor(), instructions: text },
    );
  }

  async function saveEditor() {
    if (!editor) return;
    const hasFrontmatter = /^---\s*\n/.test(editor.instructions);
    if (!editor.name.trim() && !hasFrontmatter) {
      setEditorError("Give the skill a name.");
      return;
    }
    if (editor.instructions.trim().length < 20) {
      setEditorError("Add instructions the agent can follow.");
      return;
    }
    setSaving(true);
    setEditorError("");
    try {
      if (editor.id) {
        await data.update(editor.id, {
          name: editor.name,
          description: editor.description,
          instructions: editor.instructions,
          enabled: editor.enabled,
        });
      } else {
        await data.add({
          name: editor.name,
          description: editor.description,
          instructions: editor.instructions,
          enabled: editor.enabled,
        });
      }
      setEditor(null);
      toastManager.add({
        title: editor.id ? "Skill updated" : "Skill added",
        description: `${editor.name || "The skill"} is available to agents.`,
        type: "success",
      });
    } catch (cause) {
      setEditorError(
        cause instanceof Error
          ? cause.message
          : "The skill could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await data.remove(deleteTarget.id);
      toastManager.add({
        title: "Skill deleted",
        description: `${deleteTarget.name} was removed.`,
        type: "info",
      });
      setDeleteTarget(null);
    } catch (cause) {
      toastManager.add({
        title: "Could not delete the skill",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative block min-w-44 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-3.5 text-muted-foreground"
          />
          <Input
            aria-label="Filter skills"
            className="ps-8 text-[12.5px]"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search skills"
            size="sm"
            value={query}
          />
        </label>
        <div className="w-32 shrink-0">
          <Select
            items={SOURCE_OPTIONS.map((option) => ({ ...option }))}
            onValueChange={(next) => {
              const value = (next as { value?: SourceFilter } | null)?.value;
              if (value) setFilter(value);
            }}
            value={
              SOURCE_OPTIONS.map((option) => ({ ...option })).find(
                (option) => option.value === filter,
              ) ?? null
            }
          >
            <SelectTrigger aria-label="Filter by source" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {SOURCE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={{ ...option }}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <Button
          loading={data.refreshing}
          onClick={() => void data.load(true)}
          size="sm"
          type="button"
          variant="outline"
        >
          <RefreshCw aria-hidden="true" />
          Refresh
        </Button>
        <Button onClick={openCreate} size="sm" type="button">
          <Plus aria-hidden="true" />
          Add skill
        </Button>
      </div>

      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
        {data.loading
          ? "Reading skills…"
          : `${filtered.length}/${skills.length} skills · ${enabledCount} enabled · ${data.payload?.roots.length ?? 0} machine locations`}
      </p>

      {data.error ? (
        <p
          className="rounded-xl border border-destructive/24 bg-destructive/8 px-3.5 py-2.5 text-[12px] text-destructive-foreground"
          role="alert"
        >
          {data.error}
        </p>
      ) : null}

      {data.loading && !data.payload ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton className="h-16 rounded-xl" key={item} />
          ))}
        </div>
      ) : null}

      {!data.loading && !skills.length ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-300">
            <Sparkles aria-hidden="true" className="size-5" />
          </span>
          <p className="text-[14px] font-medium">No skills yet</p>
          <p className="max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">
            Add a skill here, or install one in the machine&apos;s skill folders.
            Koda reads the name and description first, then loads the full
            instructions when they are needed.
          </p>
          <Button onClick={openCreate} size="sm" type="button">
            Add a skill
          </Button>
        </div>
      ) : null}

      {!data.loading && skills.length > 0 && !filtered.length ? (
        <div className="rounded-xl border border-border/60 bg-card/40 px-4 py-8 text-center text-[12px] text-muted-foreground">
          No skills match “{query.trim()}”.
        </div>
      ) : null}

      {groups.map((group) => {
        const GroupIcon = group.icon;
        return (
          <section key={group.key}>
            <div className="mb-2 flex items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-md border border-border/60 bg-card text-muted-foreground">
                <GroupIcon aria-hidden="true" className="size-3.5" />
              </span>
              <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/70">
                {group.title}
              </h2>
              <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/50">
                {group.items.length}
              </span>
            </div>
            <p className="mb-2 text-[11.5px] leading-relaxed text-muted-foreground">
              {group.hint}
            </p>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card/40">
              {group.items.map((skill) => (
                <li
                  className={cn(
                    "flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-accent/20 sm:px-4",
                    !skill.enabled && "opacity-60",
                  )}
                  key={skill.id}
                >
                  <PluginIconTile
                    className="mt-0.5 size-9"
                    dimmed={!skill.enabled}
                    icon={resolveSkillIcon(skill)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-[13.5px] font-medium text-foreground">
                        {skill.name}
                      </p>
                      {skill.kind === "routine" ? (
                        <span className="rounded-full border border-border/60 px-1.5 py-px font-mono text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground/70">
                          routine
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 max-w-2xl text-[11.5px] leading-relaxed text-muted-foreground">
                      {skill.description}
                    </p>
                    {skill.location ? (
                      <p className="mt-1 truncate font-mono text-[9.5px] text-muted-foreground/50">
                        {skill.location}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 self-center">
                    {skill.source === "app" ? (
                      <>
                        <Button
                          aria-label={`Edit ${skill.name}`}
                          className="size-7 text-muted-foreground"
                          onClick={() => openEdit(skill)}
                          size="icon-xs"
                          type="button"
                          variant="ghost"
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          aria-label={`Delete ${skill.name}`}
                          className="size-7 text-muted-foreground hover:text-destructive-foreground"
                          onClick={() => setDeleteTarget(skill)}
                          size="icon-xs"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </>
                    ) : null}
                    {skill.source === "builtin" ? (
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/60">
                        always on
                      </span>
                    ) : (
                      <Switch
                        aria-label={`Enable ${skill.name}`}
                        checked={skill.enabled}
                        disabled={data.busyId === skill.id}
                        onCheckedChange={(checked) =>
                          void data.toggle(skill, checked)
                        }
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <p className="text-[10.5px] leading-relaxed text-muted-foreground/60">
        Machine skills are read from{" "}
        {data.payload?.roots.length ? (
          <span className="font-mono">
            {data.payload.roots.join(" · ")}
          </span>
        ) : (
          "fixed machine folders"
        )}
        . Agents list skills on demand, so a large library never becomes part
        of every prompt. Workspace skills live in Koda and are available to
        every agent.
      </p>

      <Dialog
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
        open={Boolean(editor)}
      >
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-[14px]">
              {editor?.id ? "Edit skill" : "Add a skill"}
            </DialogTitle>
            <DialogDescription>
              Skills are markdown instructions. Paste a SKILL.md file to import
              its frontmatter and body.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field className="gap-1.5">
                <FieldLabel htmlFor="plugin-skill-name">Name</FieldLabel>
                <Input
                  id="plugin-skill-name"
                  onChange={(event) =>
                    setEditor((current) =>
                      current
                        ? { ...current, name: event.target.value }
                        : current,
                    )
                  }
                  placeholder="Release checklist"
                  value={editor?.name ?? ""}
                />
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="plugin-skill-description">
                  Description
                </FieldLabel>
                <Input
                  id="plugin-skill-description"
                  onChange={(event) =>
                    setEditor((current) =>
                      current
                        ? { ...current, description: event.target.value }
                        : current,
                    )
                  }
                  placeholder="What this skill is for"
                  value={editor?.description ?? ""}
                />
              </Field>
            </div>
            <Field className="gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="plugin-skill-instructions">
                  Instructions
                </FieldLabel>
                <input
                  accept=".md,text/markdown,text/plain"
                  aria-label="Load a skill file"
                  className="hidden"
                  onChange={(event) => {
                    void readSkillFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                  ref={fileInput}
                  type="file"
                />
                <Button
                  onClick={() => fileInput.current?.click()}
                  size="xs"
                  type="button"
                  variant="outline"
                >
                  <Upload aria-hidden="true" />
                  Load .md
                </Button>
              </div>
              <Textarea
                className="min-h-64 font-mono text-[11.5px]"
                id="plugin-skill-instructions"
                onChange={(event) =>
                  setEditor((current) =>
                    current
                      ? { ...current, instructions: event.target.value }
                      : current,
                  )
                }
                placeholder={
                  "---\nname: Release checklist\ndescription: ...\n---\n\n# When to use\n..."
                }
                rows={14}
                value={editor?.instructions ?? ""}
              />
              <FieldDescription>
                Keep it focused. The agent sees the name and description first,
                then loads the instructions only when needed.
              </FieldDescription>
            </Field>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
              <div>
                <p className="text-xs font-medium">Enabled</p>
                <p className="text-[10.5px] text-muted-foreground">
                  Turn off to hide it from agents without deleting it.
                </p>
              </div>
              <Switch
                aria-label="Enable skill"
                checked={editor?.enabled ?? true}
                onCheckedChange={(checked) =>
                  setEditor((current) =>
                    current ? { ...current, enabled: checked } : current,
                  )
                }
              />
            </div>
            {editorError ? (
              <p className="text-[11px] text-destructive-foreground">
                {editorError}
              </p>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button
              onClick={() => setEditor(null)}
              size="sm"
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              loading={saving}
              onClick={() => void saveEditor()}
              size="sm"
              type="button"
            >
              {editor?.id ? "Save changes" : "Add skill"}
            </Button>
          </DialogFooter>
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
              Delete “{deleteTarget?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes the workspace skill. Machine skills are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Cancel
            </AlertDialogClose>
            <Button
              onClick={() => void confirmDelete()}
              size="sm"
              type="button"
              variant="destructive"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
