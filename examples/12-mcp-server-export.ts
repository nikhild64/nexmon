import {
  InMemoryMCPTransport,
  MCPClient,
  MCPServer,
  Provider,
  createAgent,
  defineTool,
  exportAgentAsMCPServer,
  loadEnv,
} from "../src/index.js";
import { z } from "zod";
import type { LLMProvider } from "../src/providers/base.js";
import type { MCPTransport } from "../src/mcp/types.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 12: MCP Server Export & Bi-Directional Interoperability ===\n");

  const apiKey = process.env.NEXMON_API_KEY;

  const provider: LLMProvider = apiKey
    ? new Provider({
        apiKey,
        baseUrl: process.env.NEXMON_BASE_URL,
        model: process.env.NEXMON_MODEL || "gpt-4o-mini",
      })
    : {
        name: "MockProvider",
        model: "mock-model",
        async generate() {
          return {
            message: {
              role: "assistant",
              content: "Agent executed successfully over MCP Server transport.",
            },
            finish_reason: "stop",
          };
        },
        async *stream() {
          yield {
            delta: { content: "Agent executed successfully over MCP Server transport." },
            finish_reason: "stop",
          };
        },
      };

  // 1. Create a specialized Nexmon Agent with tools
  const mathTool = defineTool({
    name: "add_numbers",
    description: "Adds two numbers together",
    parameters: z.object({ a: z.number(), b: z.number() }),
    execute: async ({ a, b }) => `Sum: ${a + b}`,
  });

  const calculatorAgent = createAgent({
    name: "CalculatorAgent",
    instructions: "You perform fast mathematical calculations.",
    provider,
    tools: [mathTool],
  });

  // 2. Export Agent as a JSON-RPC 2.0 MCP Server
  console.log("--> 1. Exporting CalculatorAgent as an MCP Server:");
  const mcpServer = exportAgentAsMCPServer(calculatorAgent, {
    name: "calculator_mcp_server",
    version: "1.0.0",
  });
  console.log(`    Server Name: ${mcpServer.name}`);

  // 3. Create in-memory MCP Transport connecting Client directly to Server
  const inMemoryTransport = new InMemoryMCPTransport(mcpServer);

  // 4. Connect MCPClient to the exported MCPServer
  console.log("\n--> 2. Connecting MCPClient to exported MCPServer:");
  const client = new MCPClient(inMemoryTransport, { name: "test_mcp_client" });
  await client.connect();

  console.log(
    `    Client connected to: ${client.serverInfo?.name} (Protocol: v${client.serverInfo?.version})`,
  );

  // 5. Query Tools List exposed by the exported Agent MCP Server
  const toolsList = await client.listTools();
  console.log("\n--> 3. Exposed MCP Tools List:");
  for (const t of toolsList) {
    console.log(`    - [${t.name}]: ${t.description}`);
  }

  // 6. Invoke the exported Agent via MCP `tools/call`
  console.log("\n--> 4. Invoking Agent over MCP ('tools/call' method):");
  const callRes = await client.callTool("run_calculatoragent", {
    prompt: "Add 40 + 2",
  });

  console.log("    MCP Response Content:\n   ", callRes.content[0].text);

  console.log("\n=== MCP Server Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
