"use client";

import {
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import {
  createSkill,
  deleteSkill,
  fetchSkills,
  updateSkill,
} from "@/lib/skills/client";
import type {
  SkillIndexEntry,
  SkillListPayload,
} from "@/lib/skills/types";
import { cn } from "@/lib/utils";

type Editor = {
  id?: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
};

function emptyEditor(): Editor {
  return { name: "", description: "", instructions: "", enabled: true };
}

function sourceLabel(skill: SkillIndexEntry) {
  if (skill.source === "builtin") return "built in";
  if (skill.source === "app") return "app";
  return "machine";
}

export function SkillManager() {
  const [payload, setPayload] = useState<SkillListPayload | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SkillIndexEntry | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      const next = await fetchSkills(fresh);
      setPayload(next);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load skills.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // The state update happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function toggle(skill: SkillIndexEntry, enabled: boolean) {
    setBusyId(skill.id);
    try {
      await updateSkill(skill.id, { enabled });
      await load();
    } catch (cause) {
      toastManager.add({
        title: "Could not update the skill",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setBusyId(null);
    }
  }

  function openCreate() {
    setEditor(emptyEditor());
    setEditorError("");
  }

  function openEdit(skill: SkillIndexEntry) {
    const appSkill = payload?.appSkills.find((item) => item.id === skill.id);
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
        await updateSkill(editor.id, {
          name: editor.name,
          description: editor.description,
          instructions: editor.instructions,
          enabled: editor.enabled,
        });
      } else {
        await createSkill({
          name: editor.name,
          description: editor.description,
          instructions: editor.instructions,
          enabled: editor.enabled,
        });
      }
      setEditor(null);
      await load();
      toastManager.add({
        title: editor.id ? "Skill updated" : "Skill added",
        description: `${editor.name || "The skill"} is available to agents.`,
        type: "success",
      });
    } catch (cause) {
      setEditorError(
        cause instanceof Error ? cause.message : "The skill could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await deleteSkill(deleteTarget.id);
      toastManager.add({
        title: "Skill deleted",
        description: `${deleteTarget.name} was removed.`,
        type: "info",
      });
      setDeleteTarget(null);
      await load();
    } catch (cause) {
      toastManager.add({
        title: "Could not delete the skill",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    } finally {
      setBusyId(null);
    }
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

  const skills = payload?.skills ?? [];
  const appSkillIds = new Set((payload?.appSkills ?? []).map((skill) => skill.id));
  const needle = query.trim().toLowerCase();
  const visibleSkills = needle
    ? skills.filter(
        (skill) =>
          skill.name.toLowerCase().includes(needle) ||
          skill.description.toLowerCase().includes(needle) ||
          skill.source.includes(needle),
      )
    : skills;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
          {loading
            ? "Reading skills…"
            : `${visibleSkills.length}/${skills.length} skills · ${payload?.roots.length ?? 0} machine locations`}
        </p>
        <label className="relative block w-40">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-2 my-auto size-3.5 text-muted-foreground"
          />
          <Input
            aria-label="Filter skills"
            className="ps-7 text-[11.5px]"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter skills"
            size="sm"
            value={query}
          />
        </label>
        <Button onClick={() => void load(true)} size="sm" variant="outline">
          <RefreshCw aria-hidden="true" />
          Refresh
        </Button>
        <Button onClick={openCreate} size="sm">
          <Plus aria-hidden="true" />
          Add skill
        </Button>
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/24 bg-destructive/5 px-3 py-2 text-[12px] text-destructive-foreground">
          {error}
        </p>
      ) : null}

      {loading && !payload ? (
        <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/40 px-4 py-3.5 text-xs text-muted-foreground">
          <Spinner className="size-4" />
          Reading machine and workspace skills…
        </div>
      ) : null}

      {!loading && !skills.length ? (
        <div className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center">
          <p className="text-sm font-medium">No skills yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Add a skill here, or install one in `~/.agents/skills` or the project
            `.agents/skills` directory.
          </p>
        </div>
      ) : null}

      {!loading && skills.length && !visibleSkills.length ? (
        <div className="rounded-xl border border-border/60 bg-card/40 px-4 py-5 text-center text-xs text-muted-foreground">
          No skills match “{query.trim()}”.
        </div>
      ) : null}

      {visibleSkills.length ? (
        <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card/40">
          {visibleSkills.map((skill) => {
            const appSkill = appSkillIds.has(skill.id);
            return (
              <div
                className={cn(
                  "flex items-center gap-3.5 px-4 py-3 sm:px-5",
                  !skill.enabled && "opacity-55",
                )}
                key={skill.id}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    skill.enabled ? "bg-success" : "bg-muted-foreground/40",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="text-[13px] font-medium text-foreground">{skill.name}</p>
                    <span className="font-mono text-[9.5px] text-muted-foreground/60">
                      {sourceLabel(skill)}
                    </span>
                    {skill.location ? (
                      <span className="truncate font-mono text-[9px] text-muted-foreground/50">
                        {skill.location}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 max-w-2xl text-[11.5px] leading-relaxed text-muted-foreground">
                    {skill.description}
                  </p>
                </div>
                {appSkill ? (
                  <div className="flex shrink-0 items-center gap-0.5">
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
                  </div>
                ) : null}
                {skill.source === "builtin" ? (
                  <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground/60">
                    always on
                  </span>
                ) : (
                  <Switch
                    aria-label={`Enable ${skill.name}`}
                    checked={skill.enabled}
                    disabled={busyId === skill.id}
                    onCheckedChange={(checked) => void toggle(skill, checked)}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      <p className="text-[10.5px] leading-relaxed text-muted-foreground/60">
        Machine skills are read from{" "}
        <span className="font-mono">~/.agents/skills</span>,{" "}
        <span className="font-mono">~/.claude/skills</span>, and the project{" "}
        <span className="font-mono">.agents/skills</span> directory. App skills
        are stored in the workspace and available to every agent. Agents list and
        load skills on demand, so large skill files do not consume every prompt.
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
                <FieldLabel htmlFor="skill-name">Name</FieldLabel>
                <Input
                  id="skill-name"
                  onChange={(event) =>
                    setEditor((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    )
                  }
                  placeholder="Release checklist"
                  value={editor?.name ?? ""}
                />
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="skill-description">Description</FieldLabel>
                <Input
                  id="skill-description"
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
                <FieldLabel htmlFor="skill-instructions">Instructions</FieldLabel>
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
                id="skill-instructions"
                onChange={(event) =>
                  setEditor((current) =>
                    current
                      ? { ...current, instructions: event.target.value }
                      : current,
                  )
                }
                placeholder={"---\nname: Release checklist\ndescription: ...\n---\n\n# When to use\n..."}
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
              <p className="text-[11px] text-destructive-foreground">{editorError}</p>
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
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the app skill. Machine skills are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button size="sm" type="button" variant="outline" />}
            >
              Cancel
            </AlertDialogClose>
            <Button
              loading={busyId === deleteTarget?.id}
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
