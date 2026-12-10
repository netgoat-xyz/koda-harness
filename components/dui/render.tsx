"use client";

import { AlertTriangle } from "lucide-react";
import {
  Component,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { ProgramComponent } from "@/components/dui/sandbox";
import {
  DuiRuntimeContext,
  useDuiRuntime,
  type DuiComponentProps,
  type DuiRuntime,
} from "@/components/dui/runtime";
import {
  Accordion,
  Container,
  Grid,
  Row,
  ScrollArea,
  Separator,
  SplitPane,
  Stack,
  Tabs,
} from "@/components/dui/layout";
import {
  BadgeView,
  Chart,
  Code,
  DataTable,
  Json,
  KeyValue,
  Progress,
  Stat,
  StatGroup,
  Timeline,
} from "@/components/dui/data";
import {
  ActionButton,
  CheckboxField,
  DateField,
  Form,
  InputField,
  RadioField,
  SelectField,
  SliderField,
  SwitchField,
  TextareaField,
} from "@/components/dui/input";
import {
  AlertView,
  AvatarView,
  Callout,
  Card,
  EmptyStateView,
  FilePreview,
  ImageView,
  List,
  MarkdownView,
  TextView,
} from "@/components/dui/content";
import {
  AgentActivity,
  AgentStatus,
  AgentTree,
  ApprovalRequest,
  ArtifactPreview,
  ExecutionTimeline,
  TaskProgress,
  TerminalView,
  ThinkingSummary,
  ToolCallView,
} from "@/components/dui/agent";
import { componentMeta } from "@/lib/dui/registry";
import { resolveBindings } from "@/lib/dui/resolve";
import type { DuiNode } from "@/lib/dui/types";
import { cn } from "@/lib/utils";

export const DUI_RENDERERS: Record<
  string,
  ComponentType<DuiComponentProps>
> = {
  Stack,
  Row,
  Grid,
  Container,
  SplitPane,
  Tabs,
  Accordion,
  Separator,
  ScrollArea,
  Stat,
  StatGroup,
  DataTable,
  KeyValue,
  Progress,
  Badge: BadgeView,
  Timeline,
  Chart,
  CodeBlock: Code,
  JsonViewer: Json,
  Button: ActionButton,
  Input: InputField,
  Textarea: TextareaField,
  Select: SelectField,
  Checkbox: CheckboxField,
  Switch: SwitchField,
  Slider: SliderField,
  DatePicker: DateField,
  RadioGroup: RadioField,
  Form,
  Markdown: MarkdownView,
  Text: TextView,
  Callout,
  Alert: AlertView,
  Avatar: AvatarView,
  Image: ImageView,
  FilePreview,
  Card,
  List,
  EmptyState: EmptyStateView,
  AgentStatus,
  AgentActivity,
  AgentTree,
  TaskProgress,
  ExecutionTimeline,
  ToolCall: ToolCallView,
  ApprovalRequest,
  Terminal: TerminalView,
  ArtifactPreview,
  ThinkingSummary,
};

export function DuiInlineError({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] px-2.5 py-2 text-[11.5px] leading-relaxed text-destructive-foreground",
        className,
      )}
      role="status"
    >
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 opacity-70" />
      <span className="min-w-0">{message}</span>
    </div>
  );
}

class DuiNodeBoundary extends Component<
  { children: ReactNode; resetKey: unknown },
  { error: string }
> {
  state = { error: "" };

  static getDerivedStateFromError(cause: unknown) {
    return {
      error:
        cause instanceof Error && cause.message
          ? cause.message
          : "This component could not render.",
    };
  }

  componentDidCatch(cause: unknown, info: ErrorInfo) {
    if (process.env.NODE_ENV !== "production") {
      console.error("DUI component failed", cause, info.componentStack);
    }
  }

  componentDidUpdate(previous: { resetKey: unknown }) {
    if (previous.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: "" });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <DuiInlineError
          message={
            process.env.NODE_ENV === "production"
              ? "This component couldn't be displayed."
              : `This component couldn't be displayed: ${this.state.error}`
          }
        />
      );
    }
    return this.props.children;
  }
}

function ProgramNode({
  node,
  runtime,
}: {
  node: DuiNode;
  runtime: DuiRuntime;
}) {
  const definition = runtime.definitions.get((node.use ?? "").toLowerCase());
  if (!definition) {
    return (
      <DuiInlineError message={`The custom component “${node.use}” isn't available here.`} />
    );
  }
  if (definition.mode !== "program") {
    return (
      <DuiInlineError message={`The custom component “${node.use}” could not be expanded.`} />
    );
  }
  return (
    <ProgramComponent
      definition={definition}
      node={node}
      props={resolveBindings(node.props, runtime.data) as Record<string, unknown>}
      runtime={runtime}
    />
  );
}

export function DuiNodeView({ node }: { node: DuiNode }) {
  const runtime = useDuiRuntime();

  if (node.use) {
    return (
      <DuiNodeBoundary resetKey={node}>
        <ProgramNode node={node} runtime={runtime} />
      </DuiNodeBoundary>
    );
  }

  const meta = node.type ? componentMeta(node.type) : null;
  const Renderer = node.type ? DUI_RENDERERS[node.type] : null;
  if (!Renderer || !meta) {
    return (
      <DuiInlineError
        message={`Unknown component${node.type ? ` “${node.type}”` : ""}.`}
      />
    );
  }

  const props = resolveBindings(node.props, runtime.data) as Record<
    string,
    unknown
  >;
  const childNodes = Array.isArray(node.children) ? node.children : [];
  const children = childNodes.map((child, index) => (
    <DuiNodeView
      key={child.id ?? `${child.type ?? child.use ?? "node"}-${index}`}
      node={child}
    />
  ));

  return (
    <DuiNodeBoundary resetKey={node}>
      <Renderer
        childNodes={childNodes}
        node={node}
        props={props}
        runtime={runtime}
      >
        {children}
      </Renderer>
    </DuiNodeBoundary>
  );
}

export function DuiRuntimeProvider({
  runtime,
  children,
}: {
  runtime: DuiRuntime;
  children: ReactNode;
}) {
  return (
    <DuiRuntimeContext.Provider value={runtime}>
      {children}
    </DuiRuntimeContext.Provider>
  );
}
