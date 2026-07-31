import { z } from "zod";
import type { Agent } from "../core/agent.js";
import { defineTool } from "../tools/tool.js";
import { MCPServer, type MCPServerOptions } from "./server.js";

/**
 * Exports a Nexmon Agent and its tools as a fully functional JSON-RPC 2.0 MCP Server.
 */
export function exportAgentAsMCPServer(
  agent: Agent,
  options: Partial<MCPServerOptions> = {},
): MCPServer {
  const agentName = agent.config.name || "NexmonAgent";
  const sanitizedName = agentName.toLowerCase().replace(/[^a-z0-9_]/g, "_");

  // 1. Create top-level tool for running the agent directly
  const runAgentTool = defineTool({
    name: `run_${sanitizedName}`,
    description: `Execute the autonomous agent '${agentName}'. Instructions: ${(agent.config.instructions || "").slice(0, 150)}...`,
    parameters: z.object({
      prompt: z.string().describe("User prompt or task for the agent to execute"),
    }),
    execute: async ({ prompt }) => {
      const res = await agent.run({ prompt });
      return res.text;
    },
  });

  // 2. Aggregate agent sub-tools
  const tools = [runAgentTool, ...(agent.config.tools || [])];

  return new MCPServer({
    name: options.name || `mcp_server_${sanitizedName}`,
    version: options.version || "1.0.0",
    tools,
  });
}
