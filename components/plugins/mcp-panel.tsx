"use client";

import {
  Check,
  CircleAlert,
  CircleCheck,
  MoreHorizontal,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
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
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import type { McpServer } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PluginIconTile, resolveServerIcon } from "./plugin-icon";
import type { McpData } from "./use-plugin-data";

const TRANSPORTS = [
  { label: "Local command (stdio)", value: "stdio" },
  { label: "HTTP endpoint", value: "http" },
] as const;

const EXAMPLE_ENV = `# One KEY=value per line, e.g.
GITHUB_TOKEN=ghp_…
`;

const EXAMPLE_HEADERS = `{
  "Authorization": "Bearer your-token"
}`;

const PRESETS = [
  {
    name: "Filesystem",
    command: "npx",
    args: "-y @modelcontextprotocol/server-filesystem .",
    hint: "Read and write files in one folder.",
  },
  {
    name: "Memory",
    command: "npx",
    args: "-y @modelcontextprotocol/server-memory",
    hint: "A small knowledge graph the model can keep.",
  },
  {
    name: "Thinking",
    command: "npx",
    args: "-y @modelcontextprotocol/server-sequential-thinking",
    hint: "Step through hard problems in order.",
  },
] as const;

function statusLabel(server: McpServer) {
  if (server.lastStatus === "connected") return "connected";
  if (server.lastStatus === "error") return "error";
  return "not tested";
}

function ServerStatus({ server }: { server: McpServer }) {
  const status = statusLabel(server);
  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-1.5 py-px text-[9.5px] font-medium text-success">
        <CircleCheck aria-hidden="true" className="size-2.5" />
        connected
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-px text-[9.5px] font-medium text-destructive-foreground">
        <CircleAlert aria-hidden="true" className="size-2.5" />
        error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-1.5 py-px font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/60">
      <span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground/40" />
      not tested
    </span>
  );
}

function parseHeaderInput(value: string) {
  if (!value.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Headers must be valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Headers must be a JSON object.");
  }
  const headers: Record<string, string> = {};
  for (const [key, headerValue] of Object.entries(parsed)) {
    if (typeof headerValue !== "string") {
      throw new Error("Header values must be strings.");
    }
    if (key.trim()) headers[key.trim()] = headerValue;
  }
  return headers;
}

export function McpPanel({ data }: { data: McpData }) {
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [url, setUrl] = useState("");
  const [env, setEnv] = useState("");
  const [headers, setHeaders] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState<McpServer | null>(null);

  const enabledCount = data.servers.filter((server) => server.enabled).length;

  function openAdd(preset?: (typeof PRESETS)[number]) {
    setEditing(null);
    setName(preset?.name ?? "");
    setTransport("stdio");
    setCommand(preset?.command ?? "");
    setArgs(preset?.args ?? "");
    setUrl("");
    setEnv("");
    setHeaders("");
    setFormError("");
    setAddOpen(true);
  }

  function openEdit(server: McpServer) {
    setEditing(server);
    setName(server.name);
    setTransport(server.transport);
    setCommand(server.command ?? "");
    setArgs((server.args ?? []).join(" "));
    setUrl(server.url ?? "");
    setEnv(
      Object.entries(server.env ?? {})
        .map(([key, value]) => `${key}=${value}`)
        .join("\n"),
    );
    setHeaders(
      Object.keys(server.headers ?? {}).length
        ? JSON.stringify(server.headers, null, 2)
        : "",
    );
    setFormError("");
    setAddOpen(true);
  }

  async function submitAdd(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setFormError("");
    try {
      const envMap: Record<string, string> = {};
      for (const line of env.split("\n")) {
        const clean = line.replace(/^#.*$/, "").trim();
        if (!clean) continue;
        const eq = clean.indexOf("=");
        if (eq > 0) {
          envMap[clean.slice(0, eq).trim()] = clean.slice(eq + 1).trim();
        }
      }
      if (!name.trim()) throw new Error("Give the server a name.");
      if (transport === "stdio" && !command.trim()) {
        throw new Error("A stdio server needs a command, e.g. npx.");
      }
      if (transport === "http" && !/^https?:\/\//i.test(url.trim())) {
        throw new Error("An HTTP server needs a valid http(s) URL.");
      }
      const headerMap = transport === "http" ? parseHeaderInput(headers) : {};
      const payload = {
        name: name.trim(),
        transport,
        ...(transport === "stdio"
          ? {
              command: command.trim(),
              args: args.trim() ? args.trim().split(/\s+/) : [],
              env: envMap,
            }
          : { url: url.trim(), headers: headerMap }),
      };
      if (editing) {
        await data.update(editing, payload);
      } else {
        await data.add(payload);
      }
      setAddOpen(false);
      setEditing(null);
      toastManager.add({
        title: editing ? "MCP server updated" : "MCP server added",
        description: editing
          ? "The new settings are used on the next connection."
          : "Its tools become available to chats and agents.",
        type: "success",
      });
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "The server could not be saved.",
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
          {data.loading
            ? "Reading MCP servers…"
            : `${data.servers.length} servers · ${enabledCount} enabled · ${data.toolCount} tools discovered`}
        </p>
        <div className="flex items-center gap-2">
          <Button
            loading={data.refreshing}
            onClick={() => void data.load(true)}
            size="sm"
            type="button"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
          <Button onClick={() => openAdd()} size="sm" type="button">
            <Plus aria-hidden="true" />
            Add server
          </Button>
        </div>
      </div>

      {data.error ? (
        <p
          className="rounded-xl border border-destructive/24 bg-destructive/8 px-3.5 py-2.5 text-[12px] text-destructive-foreground"
          role="alert"
        >
          {data.error}
        </p>
      ) : null}

      {data.loading && !data.servers.length ? (
        <div className="flex flex-col gap-2">
          {[0, 1].map((item) => (
            <Skeleton className="h-28 rounded-xl" key={item} />
          ))}
        </div>
      ) : null}

      {!data.loading && !data.servers.length ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-xl border border-border/60 bg-card text-muted-foreground">
            <Plug aria-hidden="true" className="size-5" />
          </span>
          <p className="text-[14px] font-medium">No MCP servers connected</p>
          <p className="max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
            Model Context Protocol servers give Koda tools it does not have on
            its own: files, a database, your issue tracker. Add a stdio command
            or a streamable HTTP endpoint.
          </p>
          <Button onClick={() => openAdd()} size="sm" type="button">
            Add your first server
          </Button>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/60">
              Quick start
            </span>
            {PRESETS.map((preset) => (
              <Button
                key={preset.name}
                onClick={() => openAdd(preset)}
                size="xs"
                title={preset.hint}
                type="button"
                variant="outline"
              >
                {preset.name}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {data.servers.length ? (
        <ul className="flex flex-col gap-3">
          {data.servers.map((server) => {
            const tools = data.testedTools[server.id];
            const testError = data.testErrors[server.id];
            return (
              <li
                className={cn(
                  "rounded-xl border border-border/60 bg-card p-4 transition-colors",
                  !server.enabled && "opacity-65",
                )}
                key={server.id}
              >
                <div className="flex items-start gap-3">
                  <PluginIconTile
                    className="size-10"
                    dimmed={!server.enabled}
                    icon={resolveServerIcon(server)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-semibold">{server.name}</p>
                      <ServerStatus server={server} />
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                      {server.transport === "stdio"
                        ? `${server.command ?? ""} ${(server.args ?? []).join(" ")}`.trim()
                        : server.url}
                    </p>
                  </div>
                  <Switch
                    aria-label={`Enable ${server.name}`}
                    checked={server.enabled}
                    onCheckedChange={(checked) =>
                      void data.toggle(server, checked)
                    }
                  />
                </div>

                {testError ? (
                  <p className="mt-3 rounded-lg border border-destructive/20 bg-destructive/8 px-2.5 py-2 text-[11.5px] leading-relaxed text-destructive-foreground">
                    {testError}
                  </p>
                ) : null}

                {tools ? (
                  <div className="mt-3 rounded-lg border border-border/60 bg-muted/25 p-2.5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
                      {tools.length} tool{tools.length === 1 ? "" : "s"} ready
                    </p>
                    <ul className="mt-1.5 flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                      {tools.map((tool) => (
                        <li key={tool.name}>
                          <p className="truncate font-mono text-[11px] text-foreground">
                            {tool.name}
                          </p>
                          {tool.description ? (
                            <p className="truncate text-[10.5px] text-muted-foreground">
                              {tool.description}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
                  <span className="rounded-md border border-border/60 bg-muted/30 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/70">
                    {server.transport}
                  </span>
                  {server.category ? (
                    <span className="rounded-md border border-border/60 bg-muted/30 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground/70">
                      {server.category}
                    </span>
                  ) : null}
                  {typeof server.toolCount === "number" && !tools ? (
                    <span className="font-mono text-[10px] text-muted-foreground/70">
                      {server.toolCount} tools
                    </span>
                  ) : null}
                  {server.lastError ? (
                    <span className="max-w-44 truncate font-mono text-[10px] text-muted-foreground/60">
                      {server.lastError}
                    </span>
                  ) : null}
                  <div className="ms-auto flex items-center gap-1.5">
                    <Button
                      loading={data.testingId === server.id}
                      onClick={() => void data.test(server)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <Zap aria-hidden="true" />
                      Connect &amp; list tools
                    </Button>
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            aria-label={`More actions for ${server.name}`}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          />
                        }
                      >
                        <MoreHorizontal
                          aria-hidden="true"
                          className="text-muted-foreground"
                        />
                      </MenuTrigger>
                      <MenuPopup align="end" className="w-44">
                        <MenuItem onClick={() => openEdit(server)}>
                          <Pencil aria-hidden="true" />
                          Configure
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem
                          onClick={() => void data.remove(server)}
                          variant="destructive"
                        >
                          <Trash2 aria-hidden="true" />
                          Remove
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="text-[10.5px] leading-relaxed text-muted-foreground/60">
        Enabled servers are connected when a chat or agent starts a reply. One
        broken server is skipped, never fatal. The first connect can take a
        minute while a package installs or an OAuth sign-in completes. Commands,
        URLs, and environment values stay on the server; the model only sees
        the tools they expose.{" "}
        <Link
          className="underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
          href="/app/settings#tools"
        >
          Settings → Tools
        </Link>{" "}
        controls whether MCP tools reach a conversation.
      </p>

      <Dialog
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setEditing(null);
        }}
        open={addOpen}
      >
        <DialogPopup>
          <form onSubmit={submitAdd}>
            <DialogHeader>
              <DialogTitle>
                {editing ? "Edit MCP server" : "Add MCP server"}
              </DialogTitle>
              <DialogDescription>
                {editing
                  ? "Update the command, endpoint, or credentials. The next connection uses the new settings."
                  : "Connect a Model Context Protocol server. Its tools become callable by every chat and agent."}
              </DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">
              <Field>
                <FieldLabel htmlFor="mcp-name">Name</FieldLabel>
                <Input
                  autoFocus
                  id="mcp-name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="GitHub"
                  value={name}
                />
              </Field>
              <Field>
                <FieldLabel>Transport</FieldLabel>
                <Select
                  items={TRANSPORTS.map((item) => ({
                    label: item.label,
                    value: item.value,
                  }))}
                  onValueChange={(next) => {
                    const value = (
                      next as { value?: "stdio" | "http" } | null
                    )?.value;
                    if (value) setTransport(value);
                  }}
                  value={{
                    label: TRANSPORTS.find((item) => item.value === transport)
                      ?.label,
                    value: transport,
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {TRANSPORTS.map((item) => (
                      <SelectItem
                        key={item.value}
                        value={{ label: item.label, value: item.value }}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </Field>
              {transport === "stdio" ? (
                <>
                  <Field>
                    <FieldLabel htmlFor="mcp-command">Command</FieldLabel>
                    <Input
                      id="mcp-command"
                      onChange={(event) => setCommand(event.target.value)}
                      placeholder="npx"
                      value={command}
                    />
                    <FieldDescription>
                      The binary to launch, e.g. npx, uvx, or docker.
                    </FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="mcp-args">Arguments</FieldLabel>
                    <Input
                      id="mcp-args"
                      onChange={(event) => setArgs(event.target.value)}
                      placeholder="-y @modelcontextprotocol/server-github"
                      value={args}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="mcp-env">Environment</FieldLabel>
                    <Textarea
                      id="mcp-env"
                      onChange={(event) => setEnv(event.target.value)}
                      placeholder={EXAMPLE_ENV}
                      rows={4}
                      value={env}
                    />
                    <FieldDescription>
                      One KEY=value per line. Values are stored server-side and
                      never shown to the model.
                    </FieldDescription>
                  </Field>
                </>
              ) : (
                <>
                  <Field>
                    <FieldLabel htmlFor="mcp-url">Endpoint URL</FieldLabel>
                    <Input
                      id="mcp-url"
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder="https://mcp.example.com/mcp"
                      value={url}
                    />
                    <FieldDescription>
                      A streamable HTTP MCP endpoint.
                    </FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="mcp-headers">Headers (JSON)</FieldLabel>
                    <Textarea
                      id="mcp-headers"
                      onChange={(event) => setHeaders(event.target.value)}
                      placeholder={EXAMPLE_HEADERS}
                      rows={4}
                      value={headers}
                    />
                    <FieldDescription>
                      Optional. Use a bearer token when the server supports it.
                      Values stay server-side.
                    </FieldDescription>
                  </Field>
                </>
              )}
              {formError ? (
                <p className="text-[11px] text-destructive-foreground">
                  {formError}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button
                onClick={() => setAddOpen(false)}
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button loading={creating} type="submit">
                {editing ? (
                  <>
                    <Check aria-hidden="true" />
                    Save changes
                  </>
                ) : (
                  <>
                    <Plus aria-hidden="true" />
                    Add server
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
