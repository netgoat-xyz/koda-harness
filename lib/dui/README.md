# DUI — dynamic interfaces for agents

DUI is the agent-facing interface protocol behind the `render_ui` tool. It is
data-only: a document describes components, props, children, data, and actions.
The renderer owns layout, style, validation, and interaction.

## Canonical document

```json
{
  "v": 2,
  "id": "deploy",
  "title": "Deployment",
  "nodes": [
    {
      "id": "head",
      "type": "StatGroup",
      "props": { "columns": 2, "items": [{ "label": "Status", "value": "Healthy" }] }
    }
  ],
  "data": { "status": "healthy" },
  "actions": {
    "refresh": { "do": "prompt", "text": "Refresh the deployment status" }
  }
}
```

- Use full keys `type` / `props` / `children`. The shorthand `t` / `p` / `c` and
  alias names still work for compatibility, but the model-facing docs
  (`prompt.ts`, `skill.ts`) teach one canonical form only — extra forms make
  small models produce invalid documents.
- `v` is ignored by the tool; the normalizer always emits `"version":"2"`. It
  is useful only for detecting fenced fallback JSON in a text reply.
- Node ids are stable and are the target of patches. Duplicate ids are silently
  suffixed (`-2`), which breaks later patches.
- `{"$":"data.status"}` binds a prop to document data.
- Normalization is **lossy**: unknown components, unknown props, extra
  children, scope-blocked nodes, and invalid values are dropped with warnings.
  Missing required props are warned about but not added.

## Tool operations

| op | Purpose |
| --- | --- |
| `show` | Render or replace a surface. |
| `patch` | `update`, `set`, `append`, `create`, `replace`, `remove`, `move`. |
| `compose` | Merge sub-agent documents, deduplicating identical nodes. |
| `define` | Register a declarative or sandboxed program component. |
| `discover` | Return compact prop contracts on demand. |

`patch` `set` paths are dot-separated and may only target `data.*` or the four
document text fields (`title`, `subtitle`, `description`, `footer`). Update
operations do not resolve prop aliases, so use canonical prop names.

Hard limits: 140 nodes, depth 6, 30 children per node, 24 actions, 32 patch
operations, 24 definitions. Excess items are dropped.

Tool results keep the full document for the renderer; the model only receives a
compact acknowledgement (at most 5 warnings). Historical DUI results are
compacted again before they are sent back to a provider.

## Custom components

Declarative components use a template with `$prop` references and are expanded
at render time:

```json
{
  "component": "DeploymentSummary",
  "props": { "name": "string", "status": "string" },
  "template": {
    "type": "Row",
    "children": [
      { "type": "Text", "props": { "value": "$name" } },
      { "type": "Badge", "props": { "label": "$status", "tone": "success" } }
    ]
  }
}
```

Program components run in a sandboxed iframe (`sandbox="allow-scripts"`, CSP with
no network) using a restricted `h()` tree builder and `emit()` for actions.
Program code must end in `return <tree>` and cannot use network, storage, timers,
parent access, `eval`, or imports — those throw during definition.

Definitions accept four lifetimes: `ephemeral`, `conversation`, `agent`,
`global`. Persistence is best-effort: a database failure or a missing agent
owner degrades to a conversation-only definition.

## Model-facing documentation

- `prompt.ts` — `DUI_SYSTEM_PROMPT` (always injected) and the tool schema
  description. Teaches the canonical shape, required props, and strict rules.
- `skill.ts` — the `interfaces` skill loaded via `use_skill`. Full reference:
  component table, examples, actions, patches, bindings, advanced ops,
  wrong → right pairs, and a pre-flight checklist.

Both are intentionally conservative: they recommend built-ins over custom
components and tell the model to answer in text when unsure.

## Adding a component

1. Add metadata to `lib/dui/registry.ts` (name, aliases, props, children rules).
2. Add a renderer to `components/dui/*.tsx` and map it in
   `components/dui/render.tsx`.
3. Run `discover` for the component. If it needs required props that models
   commonly get wrong, add it to the required-props table in `skill.ts` and
   `prompt.ts`.

## Files

- `types.ts` — protocol and tool result types.
- `registry.ts` — typed component registry and discovery.
- `normalize.ts` — validation, patch application, merge, token estimate.
- `resolve.ts` — custom template expansion and data binding.
- `prompt.ts` / `skill.ts` — model-facing documentation.
- `library-server.ts` — persisted component library.
- `scopes.ts` — agent-scope component permissions.
- `components/dui/*` — renderer, sandbox, inspector, and UI primitives.
