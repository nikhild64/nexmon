import assert from "node:assert";
import { describe, it } from "node:test";
import { z } from "zod";
import {
  InMemoryMCPTransport,
  MCPClient,
  MCPServer,
  createAgent,
  defineTool,
  exportAgentAsMCPServer,
} from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

const mockProvider: LLMProvider = {
  name: "MockProvider",
  model: "mock-model",
  async generate() {
    return {
      message: { role: "assistant", content: "Exported agent response" },
      finish_reason: "stop",
    };
  },
  async *stream() {
    yield { delta: { content: "Exported agent response" }, finish_reason: "stop" };
  },
};

describe("MCPServer & Agent Export", () => {
  it("handles initialize JSON-RPC request", async () => {
    const server = new MCPServer({ name: "test_mcp_server" });
    const response = await server.handleMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {},
    });

    assert.strictEqual(response.jsonrpc, "2.0");
    assert.strictEqual(response.id, 1);
    assert.ok(response.result);
    // biome-ignore lint/suspicious/noExplicitAny: JSONRPC result type
    const res = response.result as any;
    assert.strictEqual(res.serverInfo.name, "test_mcp_server");
    assert.strictEqual(res.protocolVersion, "2024-11-05");
  });

  it("lists tools and executes tool over JSON-RPC tools/call", async () => {
    const tool = defineTool({
      name: "multiply",
      description: "Multiply two numbers",
      parameters: z.object({ x: z.number(), y: z.number() }),
      execute: async ({ x, y }) => x * y,
    });

    const server = new MCPServer({ name: "math_server", tools: [tool] });

    // 1. tools/list
    const listRes = await server.handleMessage({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    // biome-ignore lint/suspicious/noExplicitAny: JSONRPC result type
    const listResult = listRes.result as any;
    assert.strictEqual(listResult.tools.length, 1);
    assert.strictEqual(listResult.tools[0].name, "multiply");

    // 2. tools/call
    const callRes = await server.handleMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "multiply",
        arguments: { x: 6, y: 7 },
      },
    });

    // biome-ignore lint/suspicious/noExplicitAny: JSONRPC result type
    const callResult = callRes.result as any;
    assert.strictEqual(callResult.isError, false);
    assert.strictEqual(callResult.content[0].text, "42");
  });

  it("exportAgentAsMCPServer exposes agent as callable MCP tool", async () => {
    const agent = createAgent({
      name: "WorkerAgent",
      instructions: "Perform work",
      provider: mockProvider,
    });

    const mcpServer = exportAgentAsMCPServer(agent);
    const transport = new InMemoryMCPTransport(mcpServer);

    const client = new MCPClient(transport);
    await client.connect();

    const tools = await client.listTools();
    assert.ok(tools.some((t) => t.name === "run_workeragent"));

    const callResult = await client.callTool("run_workeragent", { prompt: "Test run" });
    assert.strictEqual(callResult.content[0].text, "Exported agent response");
  });
});
