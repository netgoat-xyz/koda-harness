import type { McpTool } from "@/lib/mcp/types";

/**
 * Minimal MCP client: JSON-RPC 2.0 over stdio (spawned process, one JSON
 * message per line) and over streamable HTTP (POST, JSON or SSE response).
 */

const PROTOCOL_VERSION = "2025-06-18";
const CONNECT_TIMEOUT_MS = 12_000;
const CALL_TIMEOUT_MS = 60_000;

type JsonRpcMessage = {
  jsonrpc: "2.0";
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class McpClientError extends Error {
  constructor(
    message: string,
    public readonly serverName: string,
  ) {
    super(message);
  }
}

abstract class McpTransport {
  protected pending = new Map<string, Pending>();
  protected nextId = 1;

  protected handleLine(line: string) {
    let message: JsonRpcMessage;
    try {
      message = JSON.parse(line) as JsonRpcMessage;
    } catch {
      return;
    }
    if (message.id === undefined) return; // notification
    const pending = this.pending.get(String(message.id));
    if (!pending) return;
    this.pending.delete(String(message.id));
    clearTimeout(pending.timer);
    if (message.error) {
      pending.reject(
        new Error(message.error.message ?? "The MCP server returned an error."),
      );
    } else {
      pending.resolve(message.result);
    }
  }

  protected requestTimeout(method: string) {
    return method === "initialize" ? CONNECT_TIMEOUT_MS : CALL_TIMEOUT_MS;
  }

  abstract send(message: JsonRpcMessage): Promise<void>;
  abstract close(): void;

  async request(
    method: string,
    params?: unknown,
    timeoutMs?: number,
  ): Promise<unknown> {
    const id = this.nextId++;
    const message: JsonRpcMessage = {
      jsonrpc: "2.0",
      id,
      method,
      ...(params !== undefined ? { params } : {}),
    };
    const timeout = timeoutMs ?? this.requestTimeout(method);
    const promise = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(String(id));
        reject(
          new McpClientError(
            `${method} timed out after ${Math.round(timeout / 1000)}s.`,
            "",
          ),
        );
      }, timeout);
      this.pending.set(String(id), { resolve, reject, timer });
    });
    try {
      await this.send(message);
    } catch (cause) {
      const pending = this.pending.get(String(id));
      if (pending) {
        clearTimeout(pending.timer);
        this.pending.delete(String(id));
      }
      throw cause;
    }
    return promise;
  }

  async notify(method: string, params?: unknown): Promise<void> {
    await this.send({
      jsonrpc: "2.0",
      method,
      ...(params !== undefined ? { params } : {}),
    });
  }

  clearPending(reason: string) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
      this.pending.delete(id);
    }
  }
}

class StdioTransport extends McpTransport {
  private child:
    | {
        process: import("node:child_process").ChildProcess;
        buffer: string;
        stderrTail: string;
      }
    | null = null;
  private starting: Promise<void> | null = null;

  constructor(
    private readonly options: {
      command: string;
      args: string[];
      env?: Record<string, string>;
      name: string;
    },
  ) {
    super();
  }

  private async spawn() {
    const { spawn } = await import("node:child_process");
    const child = spawn(this.options.command, this.options.args, {
      env: { ...process.env, ...(this.options.env ?? {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const state = { process: child, buffer: "", stderrTail: "" };
    this.child = state;

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      state.buffer += chunk;
      let newline = state.buffer.indexOf("\n");
      while (newline >= 0) {
        const line = state.buffer.slice(0, newline).trim();
        state.buffer = state.buffer.slice(newline + 1);
        if (line) this.handleLine(line);
        newline = state.buffer.indexOf("\n");
      }
    });
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      state.stderrTail = (state.stderrTail + chunk).slice(-800);
    });
    child.on("error", (error: Error) => {
      this.clearPending(
        `The MCP server "${this.options.name}" could not start: ${error.message}`,
      );
      this.child = null;
    });
    child.on("exit", () => {
      this.clearPending(
        `The MCP server "${this.options.name}" exited before answering.`,
      );
      this.child = null;
    });
  }

  private async ensureProcess() {
    if (this.child) return;
    if (!this.starting) {
      this.starting = this.spawn().finally(() => {
        this.starting = null;
      });
    }
    await this.starting;
    if (!this.child) {
      throw new McpClientError(
        `The MCP server "${this.options.name}" is not running.`,
        this.options.name,
      );
    }
  }

  async send(message: JsonRpcMessage) {
    await this.ensureProcess();
    const child = this.child;
    if (!child) {
      throw new McpClientError(
        `The MCP server "${this.options.name}" is not running.`,
        this.options.name,
      );
    }
    const ok = child.process.stdin?.write(`${JSON.stringify(message)}\n`);
    if (!ok) {
      throw new McpClientError(
        `The MCP server "${this.options.name}" is not accepting input.`,
        this.options.name,
      );
    }
  }

  get stderr() {
    return this.child?.stderrTail ?? "";
  }

  close() {
    this.clearPending("The MCP connection was closed.");
    this.child?.process.kill();
    this.child = null;
  }
}

class HttpTransport extends McpTransport {
  constructor(
    private readonly options: {
      url: string;
      headers?: Record<string, string>;
      name: string;
    },
  ) {
    super();
  }

  private extractSseMessages(text: string): JsonRpcMessage[] {
    // Streamable HTTP may answer with an SSE body: data: {...}\n\n lines.
    const messages: JsonRpcMessage[] = [];
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        messages.push(JSON.parse(payload) as JsonRpcMessage);
      } catch {
        // Ignore keepalives and non-JSON comments.
      }
    }
    return messages;
  }

  async send(message: JsonRpcMessage) {
    const response = await fetch(this.options.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(this.options.headers ?? {}),
      },
      body: JSON.stringify(message),
      cache: "no-store",
      signal: AbortSignal.timeout(this.requestTimeout(message.method ?? "")),
    }).catch((cause: unknown) => {
      throw new McpClientError(
        `Could not reach the MCP server "${this.options.name}": ${
          cause instanceof Error ? cause.message : "network error"
        }`,
        this.options.name,
      );
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new McpClientError(
        `The MCP server "${this.options.name}" responded ${response.status}: ${body.slice(0, 200)}`,
        this.options.name,
      );
    }

    if (message.id === undefined) return; // notification: 202 accepted
    const contentType = response.headers.get("content-type") ?? "";
    const body = await response.text();
    if (contentType.includes("text/event-stream")) {
      for (const reply of this.extractSseMessages(body)) {
        this.handleLine(JSON.stringify(reply));
      }
      return;
    }
    this.handleLine(body);
  }

  close() {
    this.clearPending("The MCP connection was closed.");
  }
}

/** A live, initialized connection to one MCP server. */
export class McpConnection {
  private closed = false;
  readonly openedAt = Date.now();
  lastUsedAt = Date.now();
  serverInfo: { name?: string; version?: string } = {};

  constructor(
    readonly serverId: string,
    readonly serverName: string,
    private readonly transport: StdioTransport | HttpTransport,
    private readonly stdio: boolean,
  ) {}

  async initialize(timeoutMs?: number): Promise<void> {
    const result = (await this.transport.request(
      "initialize",
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "koda-harness", version: "1.0.0" },
      },
      timeoutMs,
    )) as { serverInfo?: { name?: string; version?: string } } | undefined;
    this.serverInfo = result?.serverInfo ?? {};
    await this.transport.notify("notifications/initialized");
  }

  async listTools(): Promise<McpTool[]> {
    this.lastUsedAt = Date.now();
    const result = (await this.transport.request("tools/list", {})) as
      | { tools?: McpTool[] }
      | undefined;
    this.lastUsedAt = Date.now();
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    timeoutMs?: number,
  ): Promise<{ text: string; raw: unknown; isError: boolean; stderr?: string }> {
    this.lastUsedAt = Date.now();
    const result = (await this.transport.request(
      "tools/call",
      { name, arguments: args },
      timeoutMs,
    )) as
      | {
          content?: Array<{ type?: string; text?: string }>;
          isError?: boolean;
          structuredContent?: unknown;
        }
      | undefined;
    this.lastUsedAt = Date.now();
    const text = (result?.content ?? [])
      .filter((item) => item.type === "text" && item.text)
      .map((item) => item.text ?? "")
      .join("\n")
      .slice(0, 60_000);
    return {
      text,
      raw: result?.structuredContent ?? result ?? {},
      isError: result?.isError === true,
      ...(this.stdio ? { stderr: this.transportStderr() } : {}),
    };
  }

  private transportStderr() {
    return this.transport instanceof StdioTransport
      ? this.transport.stderr.slice(-400)
      : "";
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.transport.close();
  }

  get isClosed() {
    return this.closed;
  }
}

export type TransportSpec =
  | {
      transport: "stdio";
      command: string;
      args?: string[];
      env?: Record<string, string>;
    }
  | {
      transport: "http";
      url: string;
      headers?: Record<string, string>;
    };

/** Opens (but does not initialize) a connection for a server spec. */
export function openTransport(spec: TransportSpec, name: string) {
  if (spec.transport === "stdio") {
    return new StdioTransport({
      command: spec.command,
      args: spec.args ?? [],
      env: spec.env,
      name,
    });
  }
  return new HttpTransport({ url: spec.url, headers: spec.headers, name });
}

/** Connect + initialize + handshake in one step. */
export async function connect(
  serverId: string,
  serverName: string,
  spec: TransportSpec,
  options: { connectTimeoutMs?: number } = {},
): Promise<McpConnection> {
  const connection = new McpConnection(
    serverId,
    serverName,
    openTransport(spec, serverName),
    spec.transport === "stdio",
  );
  try {
    await connection.initialize(options.connectTimeoutMs);
  } catch (cause) {
    connection.close();
    throw cause;
  }
  return connection;
}
