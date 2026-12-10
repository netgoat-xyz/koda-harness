import { componentCatalog } from "@/lib/dui/registry";

export const DUI_TOOL_NAME = "render_ui";

/**
 * Model-facing DUI docs.
 *
 * These strings are tuned for small instruction-following models (<100B): one
 * canonical syntax, complete copyable examples, explicit REQUIRED props, and
 * no aliases or alternative forms. The normalizer is intentionally lossy, so
 * the docs say plainly that bad nodes and props are dropped rather than fixed.
 */

const CANONICAL_DOC = `{"op":"show","surface":"deploy","doc":{"v":2,"id":"deploy","title":"Deployment","nodes":[{"id":"head","type":"StatGroup","props":{"columns":2,"items":[{"label":"Status","value":"Healthy"},{"label":"Rollout","value":"92%"}]}},{"id":"actions","type":"Row","props":{"gap":2},"children":[{"id":"refresh-btn","type":"Button","props":{"label":"Refresh","action":"refresh"}}]}],"actions":{"refresh":{"do":"prompt","text":"Refresh the deployment status"}}}}`;

export const DUI_TOOL_DESCRIPTION = `Render a small interface only when seeing or acting on the answer is better than reading it: status, comparisons, 3+ row result sets, plans, forms, charts with real data, agent activity. Use text for greetings, confirmations, and short explanations. Never narrate that you are rendering UI or repeat the same content in prose. Follow the interface instructions for exact syntax; unknown components, props, and extra children are dropped, not fixed. Never invent values or sources.`;

export const DUI_TOOL_PARAMETERS = {
  type: "object",
  properties: {
    op: {
      type: "string",
      enum: ["show", "patch", "define", "discover", "compose"],
      description: "show, patch, discover, define, or compose.",
    },
    surface: {
      type: "string",
      description:
        "Short stable id such as deploy. Reuse it with op:patch to update in place.",
    },
    doc: {
      type: "object",
      description:
        'Use exact keys: {"v":2,"id":"same-id","title"?,"nodes":[{"id":"n1","type":"Stack","props":{},"children"?:[...]}],"data"?,"actions"?}. Every node needs a unique short id.', 
    },
    patch: {
      type: "array",
      description:
        'Exact operations: {"op":"set","path":"data.x","value":...}, {"op":"update","id":"n1","props":{...}}, {"op":"append","id":"root","node":{...}}, {"op":"create","parent":"n1","index":0,"node":{...}}, {"op":"replace","id":"n1","node":{...}}, {"op":"remove","id":"n1"}, {"op":"move","id":"n1","parent":"root","index":0}. Use full prop names in update.props; aliases are not resolved on patches.',
      items: { type: "object", additionalProperties: true },
    },
    define: {
      type: "object",
      description:
        'Advanced. {"component":"Name","description"?,"props":{...},"template":{"type":"Row","children":[...]}} or mode:"program" with code. Prefer built-in components; call use_skill("interfaces") first.',
    },
    names: {
      type: "array",
      description:
        'Component names for op:"discover". Empty returns the catalog.',
      items: { type: "string" },
    },
    docs: {
      type: "array",
      description: 'Advanced. Documents to merge with op:"compose".',
      items: { type: "object", additionalProperties: true },
    },
    title: { type: "string" },
    scope: {
      type: "string",
      enum: ["general", "research", "coding", "infrastructure", "planning"],
    },
  },
  additionalProperties: true,
} as const;

export const DUI_SYSTEM_PROMPT = `You can render a small interface with ${DUI_TOOL_NAME} when seeing or acting on the answer is better than reading it.

DECIDE FIRST
Use a surface for: status or dashboards, comparisons, result sets of 3+ rows, plans and timelines, forms, charts with real data, agent activity.
Do not use a surface for: greetings, confirmations, one-paragraph answers, or to demonstrate capability. When unsure, answer in plain text.
Never say you are rendering UI. Do not repeat the same content in prose and in the surface. Never invent metrics, sources, or file paths.

COPY THIS SHAPE WHEN YOU RENDER
${CANONICAL_DOC}

STRICT SYNTAX — THESE ARE THE COMMON BREAKAGES
- Use full keys type / props / children. Never t / p / c. Output JSON only: double quotes, no comments, no trailing commas, no "..." placeholders.
- Every node needs a unique short id. Duplicate ids are silently renamed; patches then miss their target.
- Component names are case-sensitive built-ins. Unknown names are dropped. Catalog: ${componentCatalog()}.
- Required props must be present. Unknown props are dropped. Invalid values are dropped. Repair is lossy — check before calling.
- span, if used, is an integer 1-12. Invalid values become 12.
- tone is one of neutral, info, success, warning, danger, muted.
- One surface per answer. Card is for one distinct group, never the outer wrapper. Prefer StatGroup over three separate Stat nodes. Use DataTable for 3+ rows with under 8 columns. Charts need real labelled points.

REQUIRED PROPS — MEMORIZE THESE
Stat: label, value. StatGroup: items. DataTable: columns, rows. Chart: series as [{label,value}]. Progress: value. Badge: label.
Text: value. Markdown: text. Callout: text. Alert: text. List: items. KeyValue: items. Timeline: items. CodeBlock: code.
Button: label, action. Select: options. RadioGroup: options. Form: fields, submit.
Stack, Row, Grid, Card, Container take children. Stat, Text, Badge, Chart, DataTable, CodeBlock do not.

UPDATE IN PLACE — REUSE THE SAME surface id
{"op":"patch","surface":"deploy","patch":[{"op":"set","path":"data.rollout","value":92},{"op":"update","id":"head","props":{"columns":3}}]}
set paths may only start with data. or be exactly title, subtitle, description, footer. No array indexes. update.props must use full prop names. A patch on a surface that does not exist yet fails.

DO NOT GUESS THE ADVANCED PARTS
define, program components, compose, and exact schemas are advanced. Call use_skill with id "interfaces" before using them. Prefer built-in components; never define one that duplicates a built-in. For exact props call ${DUI_TOOL_NAME}({op:"discover",names:["DataTable"]}).`;

export const DUI_PROGRAM_GUIDE = `Advanced and sandboxed: prefer built-in components. Program components run only inside an iframe with no network and no access to the app. Define: {"component":"LabelCard","mode":"program","props":{"title":"string"},"code":"return h('div', {className:'dui-stack'}, h('p', null, props.title))"}
- code is a function body with props, h, and emit in scope. It MUST end in a return statement that returns a tree.
- h(tag, props, ...children) supports exactly: div, span, p, section, article, header, footer, strong, em, code, pre, ul, ol, li, h1, h2, h3, h4, table, thead, tbody, tr, th, td, button, label, input, textarea, select, option, svg, path, circle, rect, line, g, text, br, hr, img, form, small.
- emit(actionId, payload) sends a declared action; the parent validates it.
- Use inline style or the built-in classes dui-stack, dui-row, dui-card, dui-muted, dui-stat, dui-badge, dui-mono. URL and expression styles are rejected.
- Never use import, export, require, fetch, WebSocket, storage, timers, eval, Function, postMessage, window, parent, top, self, globalThis, or document.cookie. These throw.
- Keep it small and pure.`;
