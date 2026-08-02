import type { MCPTransport } from "./transport.js";
import type {
  JSONRPCNotification,
  JSONRPCRequest,
  JSONRPCResponse,
  MCPCallToolParams,
  MCPCallToolResult,
  MCPClientOptions,
  MCPInitializeParams,
  MCPInitializeResult,
  MCPReadResourceResult,
  MCPResourceDefinition,
  MCPResourcesListResult,
  MCPServerCapabilities,
  MCPToolDefinition,
  MCPToolsListResult,
} from "./types.js";

export class MCPClient {
  private transport: MCPTransport;
  private options: MCPClientOptions;
  private requestIdCounter = 1;
  private pendingRequests = new Map<
    string | number,
    {
      resolve: (value: unknown) => void;
      reject: (reason: unknown) => void;
      timer: NodeJS.Timeout;
    }
  >();

  public serverCapabilities: MCPServerCapabilities | null = null;
  public serverInfo: { name: string; version: string } | null = null;

  constructor(transport: MCPTransport, options: MCPClientOptions = {}) {
    this.transport = transport;
    this.options = {
      name: "nexmon-client",
      version: "1.0.0",
      requestTimeoutMs: 15000,
      ...options,
    };

    this.transport.onMessage((msg) => this.handleMessage(msg));
  }

  async connect(): Promise<MCPInitializeResult> {
    await this.transport.connect();

    const initParams: MCPInitializeParams = {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: {
        name: this.options.name || "nexmon-client",
        version: this.options.version || "1.0.0",
      },
    };

    const result = await this.request<MCPInitializeResult>("initialize", initParams);
    this.serverCapabilities = result.capabilities;
    this.serverInfo = result.serverInfo;

    // Send initialized notification
    await this.notify("notifications/initialized");

    return result;
  }

  async listTools(): Promise<MCPToolDefinition[]> {
    const result = await this.request<MCPToolsListResult>("tools/list", {});
    return result.tools || [];
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<MCPCallToolResult> {
    const params: MCPCallToolParams = {
      name,
      arguments: args,
    };
    return this.request<MCPCallToolResult>("tools/call", params);
  }

  async listResources(): Promise<MCPResourceDefinition[]> {
    const result = await this.request<MCPResourcesListResult>("resources/list", {});
    return result.resources || [];
  }

  async readResource(uri: string): Promise<MCPReadResourceResult> {
    return this.request<MCPReadResourceResult>("resources/read", { uri });
  }

  async ping(): Promise<boolean> {
    try {
      await this.request("ping", {});
      return true;
    } catch (_err) {
      return false;
    }
  }

  async close(): Promise<void> {
    for (const [id, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("MCPClient was closed."));
    }
    this.pendingRequests.clear();
    await this.transport.close();
  }

  public isConnected(): boolean {
    return this.transport.isConnected();
  }

  private request<T>(method: string, params?: unknown): Promise<T> {
    const id = this.requestIdCounter++;
    const req: JSONRPCRequest = {
      jsonrpc: "2.0",
      id,
      method,
      params,
    };

    return new Promise<T>((resolve, reject) => {
      const timeoutMs = this.options.requestTimeoutMs || 15000;
      const timer = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          const stderr =
            typeof (this.transport as unknown as { getStderr?: () => string }).getStderr ===
            "function"
              ? (this.transport as unknown as { getStderr: () => string }).getStderr()
              : "";
          const stderrInfo = stderr ? ` [stderr: ${stderr.replace(/\s+/g, " ").slice(0, 200)}]` : "";
          reject(
            new Error(
              `MCP Request timed out after ${timeoutMs}ms: method '${method}' (id: ${id})${stderrInfo}`,
            ),
          );
        }
      }, timeoutMs);

      this.pendingRequests.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      this.transport.send(req).catch((err) => {
        clearTimeout(timer);
        this.pendingRequests.delete(id);
        reject(err);
      });
    });
  }

  private notify(method: string, params?: unknown): Promise<void> {
    const notif: JSONRPCNotification = {
      jsonrpc: "2.0",
      method,
      params,
    };
    return this.transport.send(notif);
  }

  private handleMessage(msg: JSONRPCResponse | JSONRPCRequest | JSONRPCNotification): void {
    if (
      ("id" in msg && msg.id !== undefined && (msg as JSONRPCResponse).result !== undefined) ||
      (msg as JSONRPCResponse).error !== undefined
    ) {
      const resp = msg as JSONRPCResponse;
      const pending = this.pendingRequests.get(resp.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRequests.delete(resp.id);
        if (resp.error) {
          pending.reject(new Error(`MCP RPC Error (${resp.error.code}): ${resp.error.message}`));
        } else {
          pending.resolve(resp.result);
        }
      }
    }
  }
}
