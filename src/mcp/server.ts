import type { Tool } from "../tools/types.js";
import { zodToJsonSchema } from "../tools/types.js";
import type {
  JSONRPCRequest,
  JSONRPCResponse,
  MCPCallToolParams,
  MCPCallToolResult,
  MCPInitializeResult,
  MCPToolDefinition,
  MCPToolsListResult,
} from "./types.js";

export interface MCPServerOptions {
  name: string;
  version?: string;
  // biome-ignore lint/suspicious/noExplicitAny: Heterogeneous tool list support
  tools?: Tool<any, any>[];
}

/**
 * MCPServer implements JSON-RPC 2.0 endpoint handling for Model Context Protocol (MCP).
 */
export class MCPServer {
  public readonly name: string;
  public readonly version: string;
  // biome-ignore lint/suspicious/noExplicitAny: Tool storage
  private tools: Map<string, Tool<any, any>> = new Map();

  constructor(options: MCPServerOptions) {
    this.name = options.name;
    this.version = options.version || "1.0.0";
    if (options.tools) {
      for (const tool of options.tools) {
        this.registerTool(tool);
      }
    }
  }

  /**
   * Register a native Nexmon tool to be served over MCP.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Heterogeneous tool registration
  registerTool(tool: Tool<any, any>): void {
    this.tools.set(tool.name, tool);
  }

  /**
   * Process an incoming JSON-RPC 2.0 request and return a JSON-RPC response.
   */
  async handleMessage(request: JSONRPCRequest): Promise<JSONRPCResponse> {
    const { id, method, params } = request;

    switch (method) {
      case "initialize": {
        const result: MCPInitializeResult = {
          protocolVersion: "2024-11-05",
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: this.name,
            version: this.version,
          },
        };
        return { jsonrpc: "2.0", id, result };
      }

      case "tools/list": {
        const mcpTools: MCPToolDefinition[] = Array.from(this.tools.values()).map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: zodToJsonSchema(t.parameters) as MCPToolDefinition["inputSchema"],
        }));

        const result: MCPToolsListResult = { tools: mcpTools };
        return { jsonrpc: "2.0", id, result };
      }

      case "tools/call": {
        const callParams = params as MCPCallToolParams;
        if (!callParams || !callParams.name) {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "Invalid params: tool 'name' is required." },
          };
        }

        const tool = this.tools.get(callParams.name);
        if (!tool) {
          return {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32601,
              message: `Tool '${callParams.name}' not found on this MCP server.`,
            },
          };
        }

        try {
          const rawResult = await tool.execute(callParams.arguments || {});
          const textResult =
            typeof rawResult === "string" ? rawResult : JSON.stringify(rawResult, null, 2);

          const result: MCPCallToolResult = {
            content: [{ type: "text", text: textResult }],
            isError: false,
          };
          return { jsonrpc: "2.0", id, result };
        } catch (err) {
          const errMessage = err instanceof Error ? err.message : String(err);
          const result: MCPCallToolResult = {
            content: [{ type: "text", text: `Tool Execution Error: ${errMessage}` }],
            isError: true,
          };
          return { jsonrpc: "2.0", id, result };
        }
      }

      default: {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method '${method}' not supported by this MCP server.` },
        };
      }
    }
  }
}
