"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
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
import { DuiInspector } from "@/components/dui/inspector";
import {
  DuiInlineError,
  DuiNodeView,
  DuiRuntimeProvider,
} from "@/components/dui/render";
import type { DuiDispatch, DuiRuntime } from "@/components/dui/runtime";
import type {
  DuiAction,
  DuiComponentDefinition,
  DuiDocument,
  DuiFormValue,
} from "@/lib/dui/types";
import { actionValue } from "@/lib/dui/normalize";
import { resolveDuiDocument } from "@/lib/dui/resolve";
import { runDuiToolAction } from "@/lib/dui/client";
import { isRecord } from "@/lib/dui/schema";
import { cn } from "@/lib/utils";

const SAFE_TOOL_ACTIONS = new Set([
  "get_current_time",
  "calculate",
  "search_memories",
]);

type PendingAction = {
  actionId: string;
  action: DuiAction;
  values?: Record<string, DuiFormValue>;
  nodeId?: string;
};

type Status = {
  tone: "info" | "success" | "danger";
  message: string;
};

function needsConfirmation(action: DuiAction) {
  if (action.confirm) return true;
  if (action.do === "tool") return !SAFE_TOOL_ACTIONS.has(action.name);
  return false;
}

function confirmationCopy(pending: PendingAction) {
  if (typeof pending.action.confirm === "string") return pending.action.confirm;
  if (pending.action.do === "tool") {
    return `Run ${pending.action.name} with the values from this interface.`;
  }
  if (pending.action.do === "prompt") {
    return "Send this as your next message?";
  }
  return "Run this action?";
}

function statusClass(tone: Status["tone"]) {
  return tone === "danger"
    ? "text-destructive-foreground"
    : tone === "success"
      ? "text-success-foreground"
      : "text-muted-foreground";
}

export function DuiSurface({
  document,
  definitions = [],
  onPrompt,
  disabled = false,
  warnings = [],
  className,
}: {
  document: DuiDocument;
  definitions?: DuiComponentDefinition[];
  onPrompt?: (text: string) => void;
  disabled?: boolean;
  warnings?: string[];
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [running, setRunning] = useState(false);

  const resolved = useMemo(
    () => resolveDuiDocument(document, definitions),
    [document, definitions],
  );
  const definitionList = useMemo(() => [...resolved.definitions.values()], [resolved]);

  const executeAction = useCallback(
    async (request: PendingAction) => {
      setPending(null);
      const { action, values } = request;
      if (action.do === "link") {
        window.open(action.href, "_blank", "noopener,noreferrer");
        return;
      }
      if (action.do === "copy") {
        try {
          await navigator.clipboard.writeText(String(actionValue(action.text, values)));
          setStatus({ tone: "info", message: "Copied." });
        } catch {
          setStatus({ tone: "danger", message: "Clipboard access was blocked." });
        }
        return;
      }
      if (action.do === "prompt") {
        const text = String(actionValue(action.text, values) ?? "").trim();
        if (!text) {
          setStatus({ tone: "danger", message: "This action has no prompt." });
          return;
        }
        if (!onPrompt) {
          setStatus({ tone: "danger", message: "This action can't run here." });
          return;
        }
        setStatus(null);
        onPrompt(text);
        return;
      }
      if (action.do === "tool") {
        setRunning(true);
        setStatus({ tone: "info", message: `Running ${action.name}…` });
        try {
          const result = await runDuiToolAction(action, values);
          setStatus({
            tone: "success",
            message: result.notice ?? "Action completed.",
          });
        } catch (cause) {
          setStatus({
            tone: "danger",
            message:
              cause instanceof Error ? cause.message : "The action could not finish.",
          });
        } finally {
          setRunning(false);
        }
      }
    },
    [onPrompt],
  );

  const dispatch = useCallback<DuiDispatch>(
    (actionId, values, payload, nodeId) => {
      if (disabled || running) return;
      const action = resolved.document.actions?.[actionId];
      if (!action) {
        setStatus({
          tone: "danger",
          message: `The action “${actionId}” isn't available.`,
        });
        return;
      }
      const payloadValues = isRecord(payload)
        ? (payload as Record<string, DuiFormValue>)
        : undefined;
      const merged =
        payloadValues || values
          ? { ...(payloadValues ?? {}), ...(values ?? {}) }
          : undefined;
      const request: PendingAction = {
        actionId,
        action,
        ...(merged && Object.keys(merged).length ? { values: merged } : {}),
        ...(nodeId ? { nodeId } : {}),
      };
      if (needsConfirmation(action)) {
        setPending(request);
        return;
      }
      void executeAction(request);
    },
    [disabled, executeAction, resolved.document.actions, running],
  );

  const runtime = useMemo<DuiRuntime>(
    () => ({
      surfaceId: resolved.document.id,
      document: resolved.document,
      definitions: resolved.definitions,
      data: resolved.document.data,
      actions: resolved.document.actions ?? {},
      dispatch,
      disabled: disabled || running,
    }),
    [disabled, dispatch, resolved, running],
  );

  const title = resolved.document.title;
  const subtitle = resolved.document.subtitle;
  const description = resolved.document.description;

  return (
    <DuiRuntimeProvider runtime={runtime}>
      <motion.section
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "group/dui relative flex w-full min-w-0 flex-col gap-3 text-foreground",
          className,
        )}
        data-dui-surface={resolved.document.id}
        initial={reduceMotion ? false : { opacity: 0, y: 4 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
        {title || subtitle || description ? (
          <header className="flex min-w-0 flex-col gap-0.5">
            {title ? (
              <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                {title}
              </h3>
            ) : null}
            {subtitle ? (
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
            {description ? (
              <p className="text-[11.5px] leading-relaxed text-muted-foreground/80">
                {description}
              </p>
            ) : null}
          </header>
        ) : null}

        <div className="dui-grid grid min-w-0 grid-cols-12 items-start gap-3">
          {resolved.document.nodes.map((node, index) => (
            <div
              className={cn("min-w-0", `dui-span-${node.span ?? 12}`)}
              key={node.id ?? `${node.type ?? node.use ?? "node"}-${index}`}
            >
              <DuiNodeView node={node} />
            </div>
          ))}
        </div>

        {status ? (
          <p
            aria-live="polite"
            className={cn("text-[10.5px] leading-relaxed", statusClass(status.tone))}
            role="status"
          >
            {status.message}
          </p>
        ) : null}

        {resolved.document.footer ? (
          <p className="text-[10px] text-muted-foreground/60">
            {resolved.document.footer}
          </p>
        ) : null}

        <DuiInspector
          definitions={definitionList}
          document={resolved.document}
          warnings={warnings}
        />

        <Dialog
          onOpenChange={(open) => {
            if (!open) setPending(null);
          }}
          open={Boolean(pending)}
        >
          <DialogPopup className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-[14px]">
                {pending?.action.label ?? "Confirm action"}
              </DialogTitle>
              <DialogDescription className="text-[12px] leading-relaxed">
                {pending ? confirmationCopy(pending) : ""}
              </DialogDescription>
            </DialogHeader>
            {pending?.action.do === "prompt" ? (
              <DialogPanel>
                <p className="rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-[11.5px] leading-relaxed whitespace-pre-wrap text-foreground">
                  {String(
                    actionValue(pending.action.text, pending.values) ?? "",
                  ).slice(0, 2_000)}
                </p>
              </DialogPanel>
            ) : null}
            {pending?.action.do === "tool" ? (
              <DialogPanel>
                <pre className="max-h-40 overflow-auto rounded-lg border border-border/60 bg-code px-3 py-2 font-mono text-[10.5px] leading-relaxed text-code-foreground">
                  {JSON.stringify(
                    actionValue(pending.action.args ?? {}, pending.values) ?? {},
                    null,
                    2,
                  ).slice(0, 4_000)}
                </pre>
              </DialogPanel>
            ) : null}
            <DialogFooter>
              <Button
                onClick={() => setPending(null)}
                size="sm"
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button
                onClick={() => pending && void executeAction(pending)}
                size="sm"
                type="button"
                variant={pending?.action.tone === "danger" ? "destructive" : "default"}
              >
                {pending?.action.label ?? "Confirm"}
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      </motion.section>
    </DuiRuntimeProvider>
  );
}

export function DuiSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-label="Preparing response"
      className={cn("flex w-full min-w-0 flex-col gap-2", className)}
      role="status"
    >
      <span className="dui-skeleton h-3 w-2/5 rounded-md" />
      <span className="dui-skeleton h-3 w-4/5 rounded-md [animation-delay:80ms]" />
      <span className="dui-skeleton h-16 w-full rounded-xl [animation-delay:140ms]" />
    </div>
  );
}

export function DuiFailure({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  return <DuiInlineError className={className} message={message} />;
}

export function DuiSurfaceFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("min-w-0", className)}>{children}</div>;
}
