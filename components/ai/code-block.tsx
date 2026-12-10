"use client";

import { memo, useEffect, useMemo, useState } from "react";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { Check, Copy, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

let registered = false;
function registerLanguages() {
  if (registered) return;
  registered = true;
  hljs.registerLanguage("bash", bash);
  hljs.registerLanguage("sh", bash);
  hljs.registerLanguage("shell", bash);
  hljs.registerLanguage("css", css);
  hljs.registerLanguage("diff", diff);
  hljs.registerLanguage("go", go);
  hljs.registerLanguage("javascript", javascript);
  hljs.registerLanguage("js", javascript);
  hljs.registerLanguage("jsx", javascript);
  hljs.registerLanguage("json", json);
  hljs.registerLanguage("markdown", markdown);
  hljs.registerLanguage("md", markdown);
  hljs.registerLanguage("python", python);
  hljs.registerLanguage("py", python);
  hljs.registerLanguage("rust", rust);
  hljs.registerLanguage("rs", rust);
  hljs.registerLanguage("sql", sql);
  hljs.registerLanguage("typescript", typescript);
  hljs.registerLanguage("ts", typescript);
  hljs.registerLanguage("tsx", typescript);
  hljs.registerLanguage("html", xml);
  hljs.registerLanguage("xml", xml);
  hljs.registerLanguage("yaml", yaml);
  hljs.registerLanguage("yml", yaml);
}

const LABELS: Record<string, string> = {
  bash: "Shell",
  sh: "Shell",
  shell: "Shell",
  css: "CSS",
  diff: "Diff",
  go: "Go",
  javascript: "JavaScript",
  js: "JavaScript",
  jsx: "JSX",
  json: "JSON",
  markdown: "Markdown",
  md: "Markdown",
  python: "Python",
  py: "Python",
  rust: "Rust",
  rs: "Rust",
  sql: "SQL",
  typescript: "TypeScript",
  ts: "TypeScript",
  tsx: "TSX",
  html: "HTML",
  xml: "XML",
  yaml: "YAML",
  yml: "YAML",
  text: "Text",
  txt: "Text",
};

export const CodeBlock = memo(function CodeBlock({
  code,
  language,
  filename,
  className,
  compact = false,
  streaming = false,
}: {
  code: string;
  language?: string;
  filename?: string;
  className?: string;
  compact?: boolean;
  /** Streaming code is highlighted once, when it stops changing. */
  streaming?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const normalized = (language ?? "").toLowerCase();

  const html = useMemo(() => {
    const source = code.replace(/\n$/, "");
    if (streaming) return escapeHtml(source);
    registerLanguages();
    if (!normalized || !hljs.getLanguage(normalized)) {
      return escapeHtml(source);
    }
    try {
      return hljs.highlight(source, {
        language: normalized,
        ignoreIllegals: true,
      }).value;
    } catch {
      return escapeHtml(source);
    }
  }, [code, normalized, streaming]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Clipboard may be unavailable in insecure contexts.
    }
  }

  return (
    <figure
      className={cn(
        "not-prose group/code relative my-3 w-full overflow-hidden rounded-xl border bg-code text-code-foreground shadow-xs/5",
        className,
      )}
    >
      <figcaption className="flex h-9 items-center gap-2 border-b px-3 text-[11px] text-muted-foreground">
        <Terminal aria-hidden="true" className="size-3.5" />
        <span className="truncate font-mono">
          {filename || LABELS[normalized] || normalized || "Code"}
        </span>
        <Button
          aria-label={copied ? "Copied" : "Copy code"}
          className="ml-auto -me-1 size-7 text-muted-foreground hover:text-foreground"
          onClick={copy}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </figcaption>
      <div className={cn("overflow-x-auto", compact ? "p-3" : "p-4")}>
        <pre className="font-mono text-[12.5px] leading-[1.7]">
          <code
            className={`hljs language-${normalized || "text"}`}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </pre>
      </div>
    </figure>
  );
});

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function InlineCode({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <code
      className={cn(
        "rounded-[.3rem] border border-border/70 bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground",
        className,
      )}
    >
      {children}
    </code>
  );
}

export function languageLabel(language?: string) {
  return LABELS[(language ?? "").toLowerCase()] ?? language ?? "Code";
}
