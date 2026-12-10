# Koda — hosted agent workspace with agent-native interfaces

Koda is a Next.js 16 workspace for chatting with models you choose. The chat UI is built from the
[AICSS](https://www.aicss.dev/components) agent-chat vocabulary (thinking, reasoning, tool calls,
streaming text, tables, plans, diffs, approvals, citations, voice) and reworked on top of
[Coss UI](https://coss.com/ui) + Tailwind v4 tokens.

## What works

- **Real streaming chat** with text, reasoning deltas, tool calls, token usage, stop/regenerate/edit.
- **Providers**: Ollama, llama.cpp, Groq, OpenAI / ChatGPT, Anthropic, xAI Grok, Cerebras, plus any
  custom OpenAI-compatible endpoint (and custom Anthropic Messages endpoints).
- **Reasoning effort** (`off` → `max`) mapped to Anthropic extended thinking and OpenAI reasoning effort.
- **Tools**: current time, calculator, in-depth memory search/save, **web search** (Exa when
  `EXA_API_KEY` is set, otherwise a public DuckDuckGo fallback), web fetch with citations, small
  interfaces, and unified file diffs (approval). Choose the search engine in Settings → Tools and
  test it there. Memories save immediately; file changes still ask first. Tool calls are shown
  inside the collapsible thought disclosure, so the main answer stays clean.
- **In-depth memories**: model-saved memories carry a title, summary, details, kind, tags,
  confidence, and source. Search ranks by relevance, tags/kinds, recency, confidence, and usage,
  returns a ready-to-read context block, and the workspace memory index is included in the prompt.
- **Dreaming**: each agent can consolidate its recent logs and notes in the background (daily,
  weekly, or on demand). It promotes durable facts and patterns into long-term memories, skips
  noise, and refines its own learned instructions, which are appended after your prompt. Toggle it
  and review the result in the agent's settings dialog.
- **Auxiliary models**: Settings → Models can point at an embedding model for semantic memory
  search (with a re-embed button) and a describe/transcribe model that reads image and audio
  attachments before they reach a text-only chat model. Both stay off until configured.
- **Interfaces**: when a task is easier to see or act on, the model can render a compact surface with
  stats, tables, charts, plans, forms, agent activity, and other typed components. Surfaces update in
  place with patches, reuse custom components, and continue the thread through buttons and forms.
  Plain text stays plain text. Invalid specs fail gracefully instead of leaking raw JSON or markup.
  A fenced `dui` document is accepted as a fallback for providers without tool calls.
- **Context window**: the composer shows a live gauge of how much of the model's context is left.
  Older turns are compacted automatically near the limit (or on demand with the gauge's button):
  a continuity summary is generated and injected into the system prompt while the recent tail stays
  verbatim. Per-model window sizes can be overridden in Settings → Defaults.
- **Projects**: normal chats stay outside projects. Open a project to start a chat inside it; only
  chats created from a project page are attached to that project.
- **Approvals** are persisted for file changes; rejecting a proposal records the rejection without
  writing anything. Memory saves are immediate.
- **Attachments**: images, audio (through the describe/transcribe model), and text/code files.
- **Voice input** through the browser Web Speech API with a live audio waveform.
- **Skills**: reusable workflows installed on the machine (`~/.agents/skills`, `~/.claude/skills`, project
  `.agents/skills`, and more) or added in **Settings → Skills**. Agents list skills on demand and load
  only the instructions they need, so a large library does not consume every prompt. The built-in
  `interfaces` skill carries the full guide for dynamic interfaces.
- **Marketplace**: premade agents and MCP servers from
  [netgoat-xyz/koda-harness-marketplace](https://github.com/netgoat-xyz/koda-harness-marketplace).
  Install an agent for a role or a server for Google Workspace, Microsoft 365, GitHub, Figma, Vercel,
  Cloudflare, Hugging Face, Mobbin, AgentMail, AgentPhone, and more. Agents can be customized when
  created (avatar, prompt, temperature) and shared back to the catalog with a listing editor.
  Installed agents appear in **Agents**; installed servers are managed in **Plugins → MCP servers**.
- **Agents**: each agent has its own role, system prompt, provider/model, temperature, and tool setting.
- **Storage**: chats, agents, memories, provider settings, and proposals are stored by the backend
  in a hosted MongoDB database. Users never pick or configure storage.

## Run it

```bash
bun install
cp .env.example .env   # set MONGODB_URI to your hosted cluster, or use local for development
bun dev
```

Open http://localhost:3000/app and connect a provider in **Settings → Providers**.

### Provider quick starts

| Provider | Default base URL | Notes |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434/v1` | Start `ollama serve`; refresh models in the picker. |
| llama.cpp | `http://127.0.0.1:8080/v1` | Run `llama-server -m model.gguf --port 8080`. |
| Groq | `https://api.groq.com/openai/v1` | API key. |
| OpenAI / ChatGPT | `https://api.openai.com/v1` | API key; ChatGPT subscription OAuth is not used. |
| Anthropic | `https://api.anthropic.com/v1` | Native Messages API + extended thinking. |
| xAI Grok | `https://api.x.ai/v1` | API key. |
| Cerebras | `https://api.cerebras.ai/v1` | API key. |
| Custom | your URL | Any OpenAI-compatible `/chat/completions` or Anthropic `/messages` endpoint. |

Keys are masked in API responses and kept server-side in managed storage. The server also falls back
to `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `XAI_API_KEY`, `CEREBRAS_API_KEY`,
`OLLAMA_API_KEY`, and `LLAMACPP_API_KEY` when present.

### Hosted database

`MONGODB_URI` is server-only and required. Point it at a hosted MongoDB deployment, for example:

```env
MONGODB_URI=mongodb+srv://user:password@cluster.example.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=koda_harness
```

There is no database picker in the UI. In production the app refuses a localhost URI unless
`ALLOW_LOCAL_MONGODB=1` is explicitly set for a deliberate local deployment. The health endpoint
reports storage availability and record counts without exposing the database name.

## Where things live

- `lib/ai/` — provider registry, streaming adapters, tool loop, tools, settings, SSE route helper.
- `lib/dui/` — interface protocol, typed component registry, validation, patches, merge, scopes,
  custom component library, and the `render_ui` prompt.
- `components/dui/` — surface renderer, primitives, sandboxed program runtime, text fallback,
  action dispatcher, and dev inspector.
- `lib/skills/` — machine skill discovery, app skill storage, the built-in `interfaces` skill, and
  the compact skill index.
- `lib/marketplace/` — catalog fetch, manifest validation, and the agent/MCP installers.
- `components/skills/` — the Settings → Skills manager (add, edit, enable, delete).
- `app/app/marketplace` — the community marketplace page.
- `components/ai/` — thinking, reasoning, model picker, tool cards, approval cards, data table, task
  list, file diff, sources, message actions, voice dialog, secure input, orbs, markdown/code.
- `app/api/providers`, `app/api/settings` — provider discovery/testing and workspace defaults.
- `app/api/chats/[key]/messages` and `app/api/agents/[id]/messages` — persisted SSE chat turns.
- `app/app/chat/[id]` — general chat; `app/app/agents/[id]` — per-agent chat;
  `app/app/settings` — providers, defaults, auxiliary models, and tool permissions.
- `lib/dreaming.ts` — background log-to-memory consolidation and instruction self-optimization.
- `lib/ai/embeddings.ts`, `lib/ai/media.ts` — semantic memory vectors and media fallback.

## Notes

- Tool execution happens server-side; `fetch_url` blocks private/local addresses.
- Interface documents are validated against a typed component registry. Declarative components are
  data-only; program components run in a sandboxed iframe with no network, storage, or parent access.
  Invalid documents are dropped or shown as a small error, never as raw JSON.
- Machine skills are read from fixed roots (plus `KODA_SKILLS_DIR`); symlinks and large files are
  ignored. App skills are stored in the workspace. The agent receives a compact index on request and
  loads full instructions only when it calls `use_skill`.
- File-change tools only store a proposal. Koda does not write to your repository.
- If a model rejects tools, reasoning effort, or streamed usage, the engine retries without that
  feature and surfaces a notice in the chat.
