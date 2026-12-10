# System prompts

These files define Koda's **built-in** system prompt. They are read from disk
at runtime and composed into the system message before every model call.

They are deliberately **not** editable from the UI. The user can still set a
workspace prompt in Settings and per-agent prompts; those are appended after
these system instructions and cannot override them.

## Iterating

Edit any `.md` file in this directory. Changes are picked up within the
`cacheMs` window configured in [`system-prompts.config.ts`](../system-prompts.config.ts)
(default: 1 second) — no rebuild or restart needed in development.

- Files are joined in numeric/alphabetical filename order. Override this with
  an `order:` value in the frontmatter.
- Optional frontmatter keys: `order` (number), `enabled` (`false` skips the
  file), `description` (documentation only).
- Placeholders: `{{date}}` (YYYY-MM-DD), `{{isoDate}}`, `{{year}}`, `{{time}}`,
  `{{locale}}`, `{{timezone}}`, `{{location}}`, and `{{language}}`.
  `03-context.md` uses the full set. Values come from Settings → Defaults →
  Runtime context first, then request headers (`Accept-Language`, proxy geo
  headers). Anything unavailable renders as `not provided`; times fall back to
  UTC and are labelled as such rather than guessed from language or location.
- `README.md`, `title.md`, `compaction.md`, and `dreaming.md` are excluded from
  the composed system prompt. They are loaded on demand by dedicated helpers:
  titles, context-window compaction, and background dreaming.

## Title generation

`title.md` is a special prompt used to generate chat titles from the opening
message. It is not part of the main system prompt. If the model cannot produce
a title, Koda falls back to a short, deterministic title derived from the
message.
