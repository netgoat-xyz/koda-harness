export const DUI_SKILL_INSTRUCTIONS = `# Interfaces (render_ui)

Use a surface only when it is easier to see or act on than to read. Keep ordinary answers as ordinary text.

Use it for: status/dashboards, comparisons, result sets of 3+ rows, plans, timelines, forms, charts with real data, agent activity, approval choices.
Do not use it for: greetings, confirmations, one-line answers, or to show what you can do. If unsure, answer in text.
Never mention that you are rendering UI. Never repeat the same content in prose and in the surface. Never invent metrics, sources, file paths, or results.

## 1. The golden path — copy this exactly

\`\`\`json
{"op":"show","surface":"deploy","doc":{
  "v":2,
  "id":"deploy",
  "title":"Deployment",
  "nodes":[
    {"id":"head","type":"StatGroup","props":{"columns":2,"items":[
      {"label":"Status","value":"Healthy"},
      {"label":"Rollout","value":"92%"}
    ]}},
    {"id":"foot","type":"Row","props":{"gap":2},"children":[
      {"id":"refresh-btn","type":"Button","props":{"label":"Refresh","action":"refresh"}}
    ]}
  ],
  "actions":{"refresh":{"do":"prompt","text":"Refresh the deployment status"}}
}}
\`\`\`

- "v":2 is optional for tool calls (the version is added automatically). Keep it if you emit fenced fallback JSON in text.
- Use FULL keys: \`type\`, \`props\`, \`children\`. Do not use \`t\`, \`p\`, \`c\`.
- JSON only: double quotes, no comments, no trailing commas, no \`...\` placeholders.
- Every node needs a unique short id such as \`head\`, \`row-1\`, \`refresh-btn\`. Duplicate ids are silently renamed and patches then miss their target.
- Component names are case-sensitive. Unknown names, unknown props, and extra children are DROPPED — they are not repaired. Required props must be present.

## 2. Required props — get these right every time

| Component | REQUIRED props | Often useful |
| --- | --- | --- |
| Stat | \`label\`, \`value\` | \`delta\`, \`trend\`, \`hint\`, \`tone\` |
| StatGroup | \`items\` | \`columns\` 1-6, \`title\` |
| DataTable | \`columns\`, \`rows\` | \`sort\`, \`filter\`, \`title\`, \`caption\` |
| Chart | \`series\` = [{label,value}] | \`kind\` bar\\|line\\|area, \`title\`, \`unit\` |
| Progress | \`value\` 0-100 | \`label\`, \`hint\`, \`tone\` |
| Badge | \`label\` | \`tone\`, \`dot\` |
| Text | \`value\` | \`size\`, \`tone\`, \`weight\`, \`mono\` |
| Markdown | \`text\` | \`compact\` |
| Callout / Alert | \`text\` | \`title\`, \`tone\` |
| List | \`items\` | \`title\`, \`style\` bullet\\|number\\|check\\|plain |
| KeyValue / Timeline | \`items\` | \`title\`, \`columns\` (KeyValue 1-3) |
| CodeBlock | \`code\` | \`language\`, \`filename\` |
| Button | \`label\`, \`action\` | \`variant\`, \`size\`, \`icon\` |
| Select / RadioGroup | \`options\` | \`label\`, \`name\`, \`value\` |
| Form | \`fields\`, \`submit\` | \`submitLabel\`, \`title\`, \`columns\` 1-2 |

Layout that accepts children: Stack, Row, Grid, Card, Container, SplitPane, Tabs, Accordion, ScrollArea, Form.
Leaf components that do NOT accept children: Stat, StatGroup, DataTable, Chart, Progress, Badge, Text, Markdown, Callout, Alert, List, KeyValue, Timeline, CodeBlock, and every agent component.
Optional props you may use without required props: Input, Textarea, Checkbox, Switch, Slider, DatePicker — give them a \`name\` when they are inside a Form.
Tone values: \`neutral\`, \`info\`, \`success\`, \`warning\`, \`danger\`, \`muted\`. Prefer these over color words.
\`span\` is an integer 1-12 for grid width: 12 for tables/charts, 6 for two blocks, 4 for three. Invalid values become 12.

Call \`render_ui\` with \`{"op":"discover","names":["Stat","DataTable"]}\` when you need exact props for something not in this table.

## 3. Common shapes

Status row:
\`\`\`json
{"id":"health","type":"StatGroup","props":{"columns":3,"title":"Health","items":[
  {"label":"API","value":"Healthy","tone":"success"},
  {"label":"Latency","value":"112 ms"},
  {"label":"Errors","value":"0.02%"}
]}}
\`\`\`

Table (3+ rows):
\`\`\`json
{"id":"jobs","type":"DataTable","props":{"title":"Jobs","columns":["Name","Status","Owner"],"rows":[
  ["index","done","ana"],
  ["sync","running","ben"],
  ["cleanup","queued","cy"]
],"sort":true}}
\`\`\`

Chart with real labelled data:
\`\`\`json
{"id":"traffic","type":"Chart","props":{"kind":"bar","title":"Requests","series":[
  {"label":"Mon","value":120},{"label":"Tue","value":180},{"label":"Wed","value":150}
]}}
\`\`\`

Form:
\`\`\`json
{"id":"env-form","type":"Form","props":{"title":"Deploy","fields":[
  {"name":"env","label":"Environment","type":"select","options":["staging","production"]},
  {"name":"ref","label":"Git ref","type":"text"}
],"submit":"deploy","submitLabel":"Deploy"}}
\`\`\`
Form field values are inserted into \`{{name}}\` placeholders in prompt actions.

Agent activity: \`AgentStatus{name,status?,detail?,progress?}\`, \`AgentTree{agents}\`, \`TaskProgress{tasks}\`, \`ExecutionTimeline{items}\`, \`ToolCall{name,status?}\`, \`ApprovalRequest{title,approve,reject}\`.
Use these only in an agent-capable scope. In research and planning scopes some agent components are removed from the document.

## 4. Actions — declare once at the root

\`\`\`json
{"actions":{
  "refresh":{"do":"prompt","text":"Refresh status for {{env}}","label":"Refresh"},
  "calc":{"do":"tool","name":"calculate","args":{"expression":"1+1"},"label":"Run check"},
  "docs":{"do":"link","href":"https://example.com","label":"Docs"},
  "copy":{"do":"copy","text":"deploy --env staging","label":"Copy"}
}}
\`\`\`
These declarations live at the document root alongside \`id\` and \`nodes\`.

- \`do\` must be \`prompt\`, \`tool\`, \`link\`, or \`copy\`. Tool names are lowercase with underscores and at least two characters.
- Buttons and form submits reference the action id as a string: \`{"type":"Button","props":{"label":"Go","action":"refresh"}}\`.
- \`prompt\` sends its text as the next user message. \`tool\` runs an allow-listed server tool. \`link\` allows only http, https, and mailto.
- Add \`"confirm":true\` or \`"confirm":"short reason"\` for consequential actions.
- Do not write JavaScript handlers in a document. Only action ids.
- An undeclared action id warns and the button does nothing. Check that every action id exists.

## 5. Data binding

Bind a prop to document data with \`{"$":"data.deploy.status"}\` and put the value in root \`"data"\`:
\`\`\`json
{"data":{"deploy":{"status":"Healthy"}},"nodes":[
  {"id":"s","type":"Badge","props":{"label":{"$":"data.deploy.status"},"tone":"success"}}
]}
\`\`\`
Bindings can be nested in objects and arrays. Add \`"or":"fallback"\` inside the binding object if the path may be missing.
\`{{field}}\` is different: it substitutes form values into action text.

## 6. Patches — update, do not rebuild

Use the SAME \`surface\` id as the original show. A patch on a surface that does not exist fails.

\`\`\`json
{"op":"patch","surface":"deploy","patch":[
  {"op":"set","path":"data.rollout","value":92},
  {"op":"update","id":"head","props":{"columns":3}},
  {"op":"append","id":"foot","node":{"id":"note","type":"Callout","props":{"text":"Done","tone":"success"}}}
]}
\`\`\`

- Operations: \`set\` (path + value), \`update\` (id + props), \`append\` (parent id + node), \`create\` (parent + index + node), \`replace\` (id + node), \`remove\` (id), \`move\` (id + parent).
- \`set\` paths are dot-separated only and may ONLY start with \`data.\` or be exactly \`title\`, \`subtitle\`, \`description\`, \`footer\`. No array indexes. Everything else is rejected.
- \`update.props\` must use full prop names. Prop aliases are not resolved on patches.
- Prefer one \`set\` on data over replacing a whole node.
- Maximum 32 operations per patch; extras are silently dropped.

## 7. Advanced — read before using

Custom components and program components are optional. Prefer a built-in. Never define a component with a built-in name.
- \`{"op":"define","define":{"component":"DeploymentSummary","props":{"name":"string","status":"string"},"template":{"type":"Row","children":[{"type":"Text","props":{"value":"$name"}},{"type":"Badge","props":{"label":"$status"}}]}}}\`
- Use it with \`{"id":"summary","type":"DeploymentSummary","props":{"name":"API","status":"Healthy"}}\`. Template references use exact \`$name\`, inline \`$name rollout\`, or \`{"$prop":"name"}\`.
- \`define.lifecycle\` accepts \`ephemeral\`, \`conversation\`, \`agent\`, \`global\`. Use \`conversation\` unless you need wider reuse.
- Program mode: \`{"component":"Name","mode":"program","props":{...},"code":"return h('div',null,props.title)"}\`. Code is a function body that MUST return a tree. \`h\` supports div, span, p, section, article, header, footer, strong, em, code, pre, ul, ol, li, h1-h4, table, thead, tbody, tr, th, td, button, label, input, textarea, select, option, svg, path, circle, rect, line, g, text, br, hr, img, form, small. \`emit(actionId,payload)\` sends a declared action.
- Program code must not use import, export, require, fetch, WebSocket, storage, timers, eval, Function, postMessage, window, parent, top, self, globalThis, or document.cookie. These throw.
- \`op:"compose"\` merges sub-agent documents. Pass \`surface\`, an optional \`title\`, and \`docs\` as an array of the documents to merge; identical nodes are deduplicated and colliding ids are remapped.

## 8. Hard limits

140 nodes, depth 6, 30 children per node, 24 actions, 32 patch operations, 24 definitions, 10 columns and 80 rows in a table.
Excess items are dropped with a warning you may not see. Summarize large data instead of sending it all.

## 9. Wrong → right

| Wrong | Right |
| --- | --- |
| \`{"id":"s","t":"Stat","p":{"label":"X","value":1}}\` | \`{"id":"s","type":"Stat","props":{"label":"X","value":1}}\` |
| \`{"type":"Stat","props":{"value":1}}\` | Add required \`label\`. |
| \`{"type":"Text","children":[...]}\` | Text has no children; use Markdown or Stack. |
| Button with \`action":"go"\` but no root \`actions.go\` | Declare \`actions.go\` at the document root. |
| \`{"op":"set","path":"nodes.0.props.value","value":1}\` | \`{"op":"set","path":"data.value","value":1}\` |
| \`{"op":"update","id":"s","props":{"label":"X"}}\` on a fresh chat | First call \`op:"show"\`, then patch. |
| Card wrapping the entire answer | Stack or Row at the root; Card only for one group. |
| Three separate Stat cards for related numbers | One StatGroup with \`items\`. |
| Chart without data or with invented numbers | Use real labelled points, or answer in text. |

## 10. Pre-flight check — do this before every call

1. Is a surface actually warranted? If not, answer in text.
2. Does the document have \`id\` and a \`nodes\` array with unique short ids?
3. Are all required props present, with exact names and valid values?
4. Are all component names exact built-ins, with no children on leaf nodes?
5. Is every action id declared at the root?
6. For patches: does the surface exist, and is every \`set\` path under \`data.\` or one of the four text fields?
7. Is there any invented number, source, or path? If yes, remove it.`;
