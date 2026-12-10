"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DuiComponentDefinition, DuiFormValue } from "@/lib/dui/types";
import type { DuiComponentProps } from "@/components/dui/runtime";

type Theme = {
  background: string;
  foreground: string;
  muted: string;
  border: string;
  card: string;
  primary: string;
  primaryForeground: string;
  info: string;
  success: string;
  warning: string;
  danger: string;
  fontFamily: string;
};

function resolveColor(name: string, property: string, fallback: string) {
  try {
    const element = document.createElement("span");
    element.style.setProperty(property, `var(${name})`);
    element.style.position = "absolute";
    element.style.opacity = "0";
    element.style.pointerEvents = "none";
    document.body.appendChild(element);
    const value = getComputedStyle(element)[
      property === "background-color" ? "backgroundColor" : "color"
    ];
    element.remove();
    return value || fallback;
  } catch {
    return fallback;
  }
}

function readTheme(): Theme {
  const styles = getComputedStyle(document.documentElement);
  return {
    background: resolveColor("--background", "background-color", "#0a0a0a"),
    foreground: resolveColor("--foreground", "color", "#f4f4f5"),
    muted: resolveColor("--muted-foreground", "color", "#a1a1aa"),
    border: resolveColor("--border", "background-color", "rgba(255,255,255,.08)"),
    card: resolveColor("--card", "background-color", "rgba(255,255,255,.03)"),
    primary: resolveColor("--primary", "background-color", "#f4f4f5"),
    primaryForeground: resolveColor("--primary-foreground", "color", "#0a0a0a"),
    info: resolveColor("--info", "background-color", "#60a5fa"),
    success: resolveColor("--success", "background-color", "#34d399"),
    warning: resolveColor("--warning", "background-color", "#fbbf24"),
    danger: resolveColor("--destructive", "background-color", "#f87171"),
    fontFamily: styles.fontFamily || "ui-sans-serif, system-ui, sans-serif",
  };
}

function escapeScript(value: string) {
  return value.replace(/<\/script/gi, "<\\/script");
}

const RUNTIME = `
(function () {
  var props = __PROPS__;
  var code = __CODE__;
  var root = document.getElementById("root");
  var allowed = new Set(["div","span","p","section","article","header","footer","strong","em","b","i","code","pre","ul","ol","li","h1","h2","h3","h4","table","thead","tbody","tr","th","td","button","label","input","textarea","select","option","svg","path","circle","rect","line","text","g","br","hr","img","form","small"]);
  var voidTags = new Set(["br","hr","img","input"]);
  var attrAllow = new Set(["id","title","role","type","placeholder","value","disabled","checked","min","max","step","colSpan","rowSpan","width","height","viewBox","preserveAspectRatio","d","fill","fillOpacity","stroke","strokeOpacity","strokeWidth","x","y","x1","x2","y1","y2","rx","ry","cx","cy","r","points","offset","stopColor","stopOpacity","href","src"]);
  var attrMap = { viewBox: "viewBox", preserveAspectRatio: "preserveAspectRatio", strokeWidth: "stroke-width", strokeOpacity: "stroke-opacity", fillOpacity: "fill-opacity", stopColor: "stop-color", stopOpacity: "stop-opacity", colSpan: "colspan", rowSpan: "rowspan" };
  function safeStyleValue(value) {
    var text = String(value);
    return !/url\\s*\\(|expression\\s*\\(|@import|javascript:/i.test(text);
  }
  function append(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (item) { append(parent, item); }); return; }
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  function h(tag, attrs) {
    if (typeof tag !== "string" || !allowed.has(tag.toLowerCase())) tag = "div";
    tag = tag.toLowerCase();
    var children = Array.prototype.slice.call(arguments, 2);
    if (attrs && (typeof attrs !== "object" || Array.isArray(attrs))) {
      children.unshift(attrs);
      attrs = null;
    }
    var element = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === "className" || key === "class") {
          element.setAttribute("class", String(value));
          return;
        }
        if (key === "style" && typeof value === "object") {
          Object.keys(value).forEach(function (property) {
            if (safeStyleValue(value[property])) element.style.setProperty(property, String(value[property]));
          });
          return;
        }
        if (/^on[A-Z]/.test(key) && typeof value === "function") {
          if (["onClick","onInput","onChange","onSubmit","onFocus","onBlur"].indexOf(key) >= 0) {
            element[key.toLowerCase()] = value;
          }
          return;
        }
        if (/^(aria-|data-)/.test(key) || attrAllow.has(key)) {
          if (key === "href" && !/^https?:/i.test(String(value))) return;
          if (key === "src" && !/^data:image\\//i.test(String(value))) return;
          var name = attrMap[key] || key;
          element.setAttribute(name, String(value));
        }
      });
    }
    children.forEach(function (child) { append(element, child); });
    if (voidTags.has(tag)) return element;
    return element;
  }
  function emit(action, payload) {
    var safe = null;
    try {
      safe = payload === undefined ? null : JSON.parse(JSON.stringify(payload));
    } catch (error) {
      safe = null;
    }
    window.parent.postMessage({ __dui: 1, type: "emit", action: String(action).slice(0, 80), payload: safe }, "*");
  }
  function postHeight() {
    var height = Math.ceil(document.body.getBoundingClientRect().height);
    window.parent.postMessage({ __dui: 1, type: "height", height: Math.min(900, Math.max(24, height)) }, "*");
  }
  window.addEventListener("error", function (event) {
    window.parent.postMessage({ __dui: 1, type: "error", message: String(event.message || "Render failed").slice(0, 240) }, "*");
  });
  window.addEventListener("message", function (event) {
    if (event.data && event.data.__duiPing) {
      window.parent.postMessage({ __dui: 1, type: "ready" }, "*");
      requestAnimationFrame(postHeight);
    }
  });
  try {
    var blocked = ["window","document","parent","top","self","globalThis","location","navigator","history","localStorage","sessionStorage","indexedDB","caches","fetch","XMLHttpRequest","WebSocket","postMessage","Function","setTimeout","setInterval","queueMicrotask","requestAnimationFrame","importScripts"];
    var factory = new Function(["props","h","emit"].concat(blocked).join(","), '"use strict";\\n' + code);
    var factoryArgs = [props, h, emit];
    for (var blockedIndex = 0; blockedIndex < blocked.length; blockedIndex++) factoryArgs.push(undefined);
    var tree = factory.apply(null, factoryArgs);
    if (tree !== null && tree !== undefined) append(root, tree);
    window.parent.postMessage({ __dui: 1, type: "ready" }, "*");
    requestAnimationFrame(postHeight);
    if (window.ResizeObserver) new ResizeObserver(postHeight).observe(document.body);
  } catch (error) {
    window.parent.postMessage({ __dui: 1, type: "error", message: String(error && error.message ? error.message : error).slice(0, 240) }, "*");
  }
})();
`;

export function buildDocument(
  definition: DuiComponentDefinition,
  props: Record<string, unknown>,
  theme: Theme,
) {
  const propsJson = escapeScript(JSON.stringify(props ?? {}));
  const codeJson = escapeScript(JSON.stringify(definition.code ?? "return null;"));
  const runtime = escapeScript(
    RUNTIME.replace("__PROPS__", propsJson).replace("__CODE__", codeJson),
  );
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval';" />
<style>
  :root {
    --background: ${theme.background};
    --foreground: ${theme.foreground};
    --muted: ${theme.muted};
    --border: ${theme.border};
    --card: ${theme.card};
    --primary: ${theme.primary};
    --primary-foreground: ${theme.primaryForeground};
    --info: ${theme.info};
    --success: ${theme.success};
    --warning: ${theme.warning};
    --danger: ${theme.danger};
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: transparent; color: var(--foreground); font-family: ${theme.fontFamily}; font-size: 13px; line-height: 1.55; }
  body { overflow: hidden; }
  h1, h2, h3, h4, p { margin: 0; }
  h1 { font-size: 18px; font-weight: 600; letter-spacing: -0.02em; }
  h2 { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
  h3, h4 { font-size: 13px; font-weight: 600; }
  small { color: var(--muted); font-size: 10.5px; }
  .dui-stack { display: flex; flex-direction: column; gap: 8px; }
  .dui-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .dui-card { border: 1px solid var(--border); border-radius: 12px; background: var(--card); padding: 10px 12px; }
  .dui-muted { color: var(--muted); }
  .dui-stat { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .dui-badge { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); border-radius: 999px; padding: 1px 7px; font-size: 10px; color: var(--muted); }
  .dui-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  button { font: inherit; color: var(--primary-foreground); background: var(--primary); border: 0; border-radius: 8px; padding: 5px 10px; cursor: pointer; transition: transform 150ms ease; }
  button:active { transform: scale(0.97); }
  input, textarea, select { font: inherit; color: var(--foreground); background: transparent; border: 1px solid var(--border); border-radius: 8px; padding: 5px 8px; }
  a { color: var(--info); text-decoration: underline; text-underline-offset: 2px; }
  svg { max-width: 100%; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { padding: 4px 6px; border-bottom: 1px solid var(--border); text-align: left; }
</style>
</head>
<body>
<div id="root"></div>
<script>${runtime}</script>
</body>
</html>`;
}

export function ProgramComponent({
  definition,
  props,
  node,
  runtime,
}: {
  definition: DuiComponentDefinition;
  props: Record<string, unknown>;
  node: DuiComponentProps["node"];
  runtime: DuiComponentProps["runtime"];
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);
  const [theme, setTheme] = useState<Theme | null>(null);
  const [height, setHeight] = useState(80);
  const [error, setError] = useState("");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setTheme(readTheme()));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const srcDoc = useMemo(
    () => (theme ? buildDocument(definition, props, theme) : ""),
    [definition, props, theme],
  );

  useEffect(() => {
    let alive = true;
    const reset = window.setTimeout(() => {
      if (!alive) return;
      setError("");
      readyRef.current = false;
      setHeight(80);
    }, 0);
    const timer = window.setTimeout(() => {
      if (alive && !readyRef.current) {
        setError("This component didn't finish rendering.");
      }
    }, 1500);
    return () => {
      alive = false;
      window.clearTimeout(reset);
      window.clearTimeout(timer);
    };
  }, [srcDoc]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.__dui !== 1) return;
      if (data.type === "ready") {
        readyRef.current = true;
        setError("");
        return;
      }
      if (data.type === "height" && typeof data.height === "number") {
        setHeight(Math.min(900, Math.max(24, Math.round(data.height))));
        return;
      }
      if (data.type === "error") {
        setError(
          typeof data.message === "string"
            ? data.message.slice(0, 240)
            : "This component could not render.",
        );
        return;
      }
      if (data.type === "emit" && typeof data.action === "string") {
        const payload =
          data.payload && typeof data.payload === "object" && !Array.isArray(data.payload)
            ? (data.payload as Record<string, DuiFormValue>)
            : undefined;
        runtime.dispatch(data.action.slice(0, 80), payload, payload, node.id);
      }
    }
    window.addEventListener("message", onMessage);
    const ping = () => {
      frameRef.current?.contentWindow?.postMessage({ __duiPing: 1 }, "*");
    };
    const pings = [0, 160, 520, 1_100].map((delay) =>
      window.setTimeout(ping, delay),
    );
    return () => {
      window.removeEventListener("message", onMessage);
      for (const timer of pings) window.clearTimeout(timer);
    };
  }, [node.id, runtime]);

  if (error) {
    return (
      <div className="min-w-0 rounded-lg border border-destructive/24 bg-destructive/5 px-3 py-2 text-[11.5px] leading-relaxed text-destructive-foreground">
        <span className="font-medium">{definition.name}</span> couldn&apos;t render.
        <span className="ms-1 text-destructive-foreground/70">{error}</span>
      </div>
    );
  }

  if (!theme || !srcDoc) {
    return <div className="h-16 w-full animate-pulse rounded-xl bg-muted/30 motion-reduce:animate-none" />;
  }

  return (
    <iframe
      className="w-full rounded-xl border-0 bg-transparent"
      onLoad={() =>
        frameRef.current?.contentWindow?.postMessage({ __duiPing: 1 }, "*")
      }
      ref={frameRef}
      referrerPolicy="no-referrer"
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      style={{ height }}
      title={definition.name}
    />
  );
}
