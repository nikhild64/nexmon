import { type ChildProcess, spawn } from "node:child_process";
import * as readline from "node:readline";
import type { JSONRPCNotification, JSONRPCRequest, JSONRPCResponse } from "./types.js";

export type MessageHandler = (msg: JSONRPCResponse | JSONRPCRequest | JSONRPCNotification) => void;

export interface MCPTransport {
  connect(): Promise<void>;
  send(message: JSONRPCRequest | JSONRPCNotification): Promise<void>;
  onMessage(handler: MessageHandler): void;
  close(): Promise<void>;
  isConnected(): boolean;
}

export interface StdioMCPTransportOptions {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

/**
 * Transport for communicating with an MCP server running as a sub-process via Stdio (stdin/stdout).
 * Zero hard external dependencies, uses Node/Bun native child_process streams.
 */
export class StdioMCPTransport implements MCPTransport {
  private options: StdioMCPTransportOptions;
  private process: ChildProcess | null = null;
  private messageHandlers: MessageHandler[] = [];
  private connected = false;
  private readlineInterface: readline.Interface | null = null;

  constructor(options: StdioMCPTransportOptions) {
    this.options = options;
  }

  private stderrLog = "";

  public getStderr(): string {
    return this.stderrLog.trim();
  }

  async connect(): Promise<void> {
    if (this.connected) return;

    const env = { ...process.env, ...(this.options.env || {}) };
    const isWin = process.platform === "win32";

    this.process = spawn(this.options.command, this.options.args || [], {
      env,
      cwd: this.options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      shell: isWin,
    });

    if (!this.process.stdout || !this.process.stdin) {
      throw new Error(
        `Failed to spawn MCP process standard streams for command: ${this.options.command}`,
      );
    }

    if (this.process.stderr) {
      this.process.stderr.on("data", (chunk: Buffer) => {
        this.stderrLog += chunk.toString();
        if (this.stderrLog.length > 2000) {
          this.stderrLog = this.stderrLog.slice(-2000);
        }
      });
    }

    this.readlineInterface = readline.createInterface({
      input: this.process.stdout,
      terminal: false,
    });

    this.readlineInterface.on("line", (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed);
        for (const handler of this.messageHandlers) {
          handler(parsed);
        }
      } catch (_err) {
        // Ignore unparseable non-JSON logs emitted to stdout
      }
    });

    this.process.on("error", (err) => {
      this.connected = false;
    });

    this.process.on("exit", () => {
      this.connected = false;
    });

    this.connected = true;
  }

  async send(message: JSONRPCRequest | JSONRPCNotification): Promise<void> {
    if (!this.connected || !this.process || !this.process.stdin) {
      throw new Error("Cannot send message: StdioMCPTransport is not connected.");
    }

    const payload = `${JSON.stringify(message)}\n`;
    this.process.stdin.write(payload);
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  async close(): Promise<void> {
    if (!this.connected && !this.process) return;

    this.connected = false;
    if (this.readlineInterface) {
      this.readlineInterface.close();
      this.readlineInterface = null;
    }

    if (this.process) {
      this.process.kill("SIGTERM");
      this.process = null;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export interface SSEMCPTransportOptions {
  url: string;
  headers?: Record<string, string>;
}

/**
 * Transport for communicating with an HTTP / SSE MCP server.
 * Uses standard fetch API for requests.
 */
export class SSEMCPTransport implements MCPTransport {
  private options: SSEMCPTransportOptions;
  private messageHandlers: MessageHandler[] = [];
  private connected = false;

  constructor(options: SSEMCPTransportOptions) {
    this.options = options;
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async send(message: JSONRPCRequest | JSONRPCNotification): Promise<void> {
    if (!this.connected) {
      throw new Error("Cannot send message: SSEMCPTransport is not connected.");
    }

    const response = await fetch(this.options.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.options.headers || {}),
      },
      body: JSON.stringify(message),
    });

    if (!response.ok) {
      throw new Error(
        `HTTP MCP Transport request failed with status ${response.status}: ${response.statusText}`,
      );
    }

    const data = (await response.json()) as JSONRPCResponse | JSONRPCRequest | JSONRPCNotification;
    for (const handler of this.messageHandlers) {
      handler(data);
    }
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  async close(): Promise<void> {
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }
}

/**
 * Transport for communicating with an in-memory MCPServer instance directly.
 */
export class InMemoryMCPTransport implements MCPTransport {
  // biome-ignore lint/suspicious/noExplicitAny: Generic MCPServer instance
  private server: any;
  private messageHandlers: MessageHandler[] = [];
  private connected = false;

  // biome-ignore lint/suspicious/noExplicitAny: Generic MCPServer instance
  constructor(server: any) {
    this.server = server;
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async send(message: JSONRPCRequest | JSONRPCNotification): Promise<void> {
    if ("id" in message && message.id !== undefined) {
      const response = await this.server.handleMessage(message as JSONRPCRequest);
      for (const handler of this.messageHandlers) {
        handler(response);
      }
    }
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  async close(): Promise<void> {
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }
}
