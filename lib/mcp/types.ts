import type { McpServer } from "@/lib/types";

/** One tool advertised by an MCP server. */
export type McpTool = {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
};

/** Result of calling one MCP tool. */
export type McpCallResult = {
  /** Flattened text content. */
  text: string;
  raw: unknown;
  isError: boolean;
};

export type McpServerStatus = McpServer & {
  running: boolean;
  tools: McpTool[];
};
