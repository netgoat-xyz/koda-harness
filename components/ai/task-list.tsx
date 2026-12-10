"use client";

import { CircleCheck, ListTodo } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import type { ToolTask } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

export function TaskList({
  title,
  tasks,
  onChange,
  busy = false,
  className,
}: {
  title?: string;
  tasks: ToolTask[];
  onChange?: (tasks: ToolTask[]) => void;
  busy?: boolean;
  className?: string;
}) {
  const done = tasks.filter((task) => task.status === "done").length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const interactive = Boolean(onChange);

  function toggle(task: ToolTask, checked: boolean) {
    if (!onChange) return;
    onChange(
      tasks.map((item) =>
        item.id === task.id
          ? { ...item, status: checked ? "done" : "pending" }
          : item,
      ),
    );
  }

  return (
    <div
      className={cn(
        "not-prose overflow-hidden rounded-xl border bg-card shadow-xs/5",
        className,
      )}
      data-slot="task-list"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <ListTodo aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
          {title || "Plan"}
        </p>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {done}/{tasks.length}
        </span>
        {percent === 100 ? (
          <CircleCheck aria-hidden="true" className="size-3.5 text-success-foreground" />
        ) : null}
      </div>
      <div className="px-3 pt-2">
        <Progress aria-label="Plan progress" className="gap-0" value={percent} />
      </div>
      <ul className="flex flex-col px-1.5 py-1.5">
        {tasks.map((task) => {
          const checked = task.status === "done";
          return (
            <li
              className={cn(
                "flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors",
                interactive && "hover:bg-accent/40",
              )}
              key={task.id}
            >
              <span className="pt-0.5">
                <Checkbox
                  aria-label={task.title}
                  checked={checked}
                  disabled={!interactive || busy}
                  onCheckedChange={(next) => toggle(task, next === true)}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-[13px] leading-relaxed text-foreground",
                    checked && "text-muted-foreground line-through decoration-border",
                  )}
                >
                  {task.title}
                </span>
                {task.status === "in_progress" ? (
                  <span className="mt-0.5 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-info-foreground">
                    <span className="size-1.5 animate-pulse rounded-full bg-info" />
                    In progress
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
