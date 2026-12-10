"use client";

/* eslint-disable @next/next/no-img-element */
import { Check, ExternalLink } from "lucide-react";
import { memo, useMemo, type ComponentPropsWithoutRef, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "@/components/ai/code-block";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (node && typeof node === "object" && "props" in node) {
    return extractText(
      (node as { props?: { children?: ReactNode } }).props?.children,
    );
  }
  return "";
}

function hostOf(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

function MarkdownLink({
  href,
  children,
  ...props
}: ComponentPropsWithoutRef<"a">) {
  const external = Boolean(href && /^https?:\/\//i.test(href));
  if (!external) {
    return (
      <a
        className="font-medium text-info-foreground underline decoration-info/35 underline-offset-2 hover:decoration-info"
        href={href}
        {...props}
      >
        {children}
      </a>
    );
  }
  return (
    <a
      className="not-prose mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-border/70 bg-muted/40 px-1.5 py-0.5 align-baseline font-medium text-[0.92em] text-info-foreground no-underline transition-colors hover:bg-accent hover:text-accent-foreground"
      href={href}
      rel="noreferrer noopener"
      target="_blank"
      title={href}
      {...props}
    >
      <span className="max-w-[16rem] truncate">{children}</span>
      <span className="text-[0.8em] text-muted-foreground">{hostOf(href ?? "")}</span>
      <ExternalLink aria-hidden="true" className="size-3 shrink-0 opacity-60" />
    </a>
  );
}

const components: Components = {
  code: ({ children, className }) => {
    if (className?.includes("language-")) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="rounded-[.3rem] border border-border/70 bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">
        {children}
      </code>
    );
  },
  a: MarkdownLink,
  p: ({ children }) => (
    <p className="my-2.5 text-[15px] leading-[1.7] text-foreground first:mt-0 last:mb-0">
      {children}
    </p>
  ),
  h1: ({ children }) => (
    <h1 className="mt-5 mb-2 text-xl font-semibold tracking-tight text-foreground first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 mb-2 text-lg font-semibold tracking-tight text-foreground first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-1.5 text-base font-semibold text-foreground first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-3 mb-1 text-sm font-semibold text-foreground first:mt-0">
      {children}
    </h4>
  ),
  ul: ({ children }) => (
    <ul className="my-2.5 flex list-disc flex-col gap-1.5 ps-5 text-[15px] leading-[1.65] marker:text-muted-foreground">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2.5 flex list-decimal flex-col gap-1.5 ps-5 text-[15px] leading-[1.65] marker:text-muted-foreground">
      {children}
    </ol>
  ),
  li: ({ children, className }) => (
    <li
      className={cn(
        "ps-0.5 [&>p]:my-0.5",
        className?.includes("task-list-item") && "list-none ps-0",
        className,
      )}
    >
      {children}
    </li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-s-2 border-border ps-3 text-[15px] text-muted-foreground italic [&>p]:my-1">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-4 border-border" />,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-xl border bg-card">
      <Table>{children}</Table>
    </div>
  ),
  thead: ({ children }) => <TableHeader>{children}</TableHeader>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children }) => (
    <TableHead className="whitespace-normal">{children}</TableHead>
  ),
  td: ({ children }) => (
    <TableCell className="whitespace-normal align-top text-[13px] leading-relaxed">
      {children}
    </TableCell>
  ),
  input: (props) => {
    if (props.type !== "checkbox") return null;
    return (
      <span
        aria-hidden="true"
        className={cn(
          "me-1.5 inline-grid size-4 translate-y-[2px] place-items-center rounded-[.25rem] border",
          props.checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input bg-background",
        )}
      >
        {props.checked ? <Check className="size-3" /> : null}
      </span>
    );
  },
  img: ({ src, alt }) => (
    <span className="my-3 block overflow-hidden rounded-xl border bg-card">
      <img
        alt={alt ?? ""}
        className="max-h-[28rem] w-full object-contain"
        loading="lazy"
        src={typeof src === "string" ? src : undefined}
      />
      {alt ? (
        <span className="block border-t px-3 py-2 text-[11px] text-muted-foreground">
          {alt}
        </span>
      ) : null}
    </span>
  ),
};

export const Markdown = memo(function Markdown({
  content,
  className,
  compact = false,
  streaming = false,
}: {
  content: string;
  className?: string;
  compact?: boolean;
  /** While true, skip syntax highlighting until the message settles. */
  streaming?: boolean;
}) {
  const renderers = useMemo<Components>(
    () => ({
      ...components,
      pre: ({ children }) => {
        const child = Array.isArray(children) ? children[0] : children;
        const className =
          child && typeof child === "object" && "props" in child
            ? (child as { props?: { className?: string } }).props?.className
            : undefined;
        const code = extractText(
          child && typeof child === "object" && "props" in child
            ? (child as { props?: { children?: ReactNode } }).props?.children
            : children,
        );
        const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
        return (
          <CodeBlock code={code} language={language} streaming={streaming} />
        );
      },
    }),
    [streaming],
  );

  return (
    <div
      className={cn(
        "agent-prose min-w-0 max-w-none break-words",
        compact && "text-[13px]",
        className,
      )}
    >
      <ReactMarkdown
        components={renderers}
        remarkPlugins={[remarkGfm]}
        skipHtml
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

const URL_PATTERN = /https?:\/\/[^\s)\]}"'<>]+/g;

export function collectLinks(text: string) {
  return [...new Set(text.match(URL_PATTERN) ?? [])].map((url) => ({
    url,
    title: hostOf(url),
  }));
}
