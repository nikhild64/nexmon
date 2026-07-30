import { z } from "zod";
import { RiskLevel } from "../tools/governance.js";
import type { Tool, ToolContext } from "../tools/types.js";
import type { MCPClient } from "./client.js";
import type { MCPToolAdapterOptions, MCPToolDefinition } from "./types.js";

/**
 * Converts an MCP JSON Schema parameter object into a Zod schema object.
 */
export function jsonSchemaToZod(schema?: Record<string, unknown>): z.ZodTypeAny {
  if (!schema || typeof schema !== "object") {
    return z.object({}).passthrough();
  }

  const type = schema.type as string | undefined;

  switch (type) {
    case "string":
      return z.string();
    case "number":
    case "integer":
      return z.number();
    case "boolean":
      return z.boolean();
    case "array": {
      const items = schema.items as Record<string, unknown> | undefined;
      return z.array(jsonSchemaToZod(items));
    }
    default: {
      const properties = (schema.properties as Record<string, Record<string, unknown>>) || {};
      const required = new Set<string>((schema.required as string[]) || []);
      const shape: Record<string, z.ZodTypeAny> = {};

      for (const [key, propSchema] of Object.entries(properties)) {
        let fieldZod = jsonSchemaToZod(propSchema);
        if (!required.has(key)) {
          fieldZod = fieldZod.optional();
        }
        shape[key] = fieldZod;
      }

      return z.object(shape).passthrough();
    }
  }
}

/**
 * Converts an MCPToolDefinition fetched from an MCP server into a native Nexmon Tool instance.
 */
export function mcpToolToNexmonTool(
  client: MCPClient,
  mcpTool: MCPToolDefinition,
  options: MCPToolAdapterOptions = {},
): Tool {
  const parameters = jsonSchemaToZod(mcpTool.inputSchema);

  return {
    name: mcpTool.name,
    description: mcpTool.description || `MCP Tool '${mcpTool.name}'`,
    parameters,
    riskLevel: options.riskLevel || RiskLevel.MEDIUM,
    requiresApproval: options.requiresApproval,
    execute: async (input: Record<string, unknown>, context?: ToolContext) => {
      const result = await client.callTool(mcpTool.name, input);

      if (result.isError) {
        const errorText = result.content
          .map((item) => item.text || item.data || JSON.stringify(item))
          .join("\n");
        throw new Error(`MCP Tool '${mcpTool.name}' returned error: ${errorText}`);
      }

      const textOutput = result.content
        .map((item) => {
          if (item.type === "text") return item.text || "";
          if (item.type === "image")
            return `[Image content: mimeType=${item.mimeType || "image/png"}]`;
          return item.text || item.data || JSON.stringify(item);
        })
        .join("\n");

      return textOutput || "Success";
    },
  };
}

/**
 * Discovers and converts all tools from an MCPClient into native Nexmon Tools.
 */
export async function getToolsFromMCPClient(
  client: MCPClient,
  optionsMap: Record<string, MCPToolAdapterOptions> = {},
): Promise<Tool[]> {
  const mcpTools = await client.listTools();
  return mcpTools.map((mcpTool) => mcpToolToNexmonTool(client, mcpTool, optionsMap[mcpTool.name]));
}
