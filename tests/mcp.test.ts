import { describe, expect, test } from "bun:test";
import {
  MCPClient,
  type MCPTransport,
  type MessageHandler,
  getToolsFromMCPClient,
  mcpToolToNexmonTool,
} from "../src/index.js";

class MockMCPTransport implements MCPTransport {
  public connected = false;
  private handlers: MessageHandler[] = [];
  public sentMessages: unknown[] = [];

  async connect(): Promise<void> {
    this.connected = true;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Test mock payload
  async send(msg: any): Promise<void> {
    this.sentMessages.push(msg);

    // Auto-respond to known requests for testing
    if (msg.method === "initialize") {
      const response = {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "MockMCPServer", version: "1.0.0" },
        },
      };
      setTimeout(() => this.emit(response), 5);
    } else if (msg.method === "tools/list") {
      const response = {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          tools: [
            {
              name: "weather_search",
              description: "Get weather report by city",
              inputSchema: {
                type: "object",
                properties: {
                  city: { type: "string" },
                  days: { type: "number" },
                },
                required: ["city"],
              },
            },
          ],
        },
      };
      setTimeout(() => this.emit(response), 5);
    } else if (msg.method === "tools/call") {
      const response = {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          content: [
            {
              type: "text",
              text: `Weather in ${msg.params.arguments.city} is Sunny, 25C`,
            },
          ],
          isError: false,
        },
      };
      setTimeout(() => this.emit(response), 5);
    } else if (msg.method === "ping") {
      const response = {
        jsonrpc: "2.0",
        id: msg.id,
        result: {},
      };
      setTimeout(() => this.emit(response), 5);
    }
  }

  onMessage(handler: MessageHandler): void {
    this.handlers.push(handler);
  }

  async close(): Promise<void> {
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Test mock payload
  private emit(msg: any) {
    for (const h of this.handlers) {
      h(msg);
    }
  }
}

describe("MCP Client & Tool Adapter", () => {
  test("performs handshake and stores server info", async () => {
    const transport = new MockMCPTransport();
    const client = new MCPClient(transport);

    const initResult = await client.connect();

    expect(initResult.serverInfo.name).toBe("MockMCPServer");
    expect(client.serverCapabilities?.tools).toBeDefined();
    expect(client.isConnected()).toBe(true);

    await client.close();
  });

  test("fetches tool list from MCP server", async () => {
    const transport = new MockMCPTransport();
    const client = new MCPClient(transport);
    await client.connect();

    const tools = await client.listTools();
    expect(tools.length).toBe(1);
    expect(tools[0].name).toBe("weather_search");

    await client.close();
  });

  test("calls tool on MCP server", async () => {
    const transport = new MockMCPTransport();
    const client = new MCPClient(transport);
    await client.connect();

    const res = await client.callTool("weather_search", { city: "London" });
    expect(res.isError).toBe(false);
    expect(res.content[0].text).toContain("Weather in London is Sunny");

    await client.close();
  });

  test("converts MCP tools to native Nexmon tools via MCPToolAdapter", async () => {
    const transport = new MockMCPTransport();
    const client = new MCPClient(transport);
    await client.connect();

    const nexmonTools = await getToolsFromMCPClient(client, {
      weather_search: { riskLevel: "HIGH" },
    });

    expect(nexmonTools.length).toBe(1);
    const weatherTool = nexmonTools[0];
    expect(weatherTool.name).toBe("weather_search");
    expect(weatherTool.riskLevel).toBe("HIGH");

    // Execute converted tool
    const output = await weatherTool.execute({ city: "Tokyo" });
    expect(output).toBe("Weather in Tokyo is Sunny, 25C");

    await client.close();
  });
});
