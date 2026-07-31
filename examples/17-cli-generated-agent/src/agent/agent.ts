import { createAgent } from "../../../../src/index.js";
import { providerConfig } from "../config/provider.js";
import { systemTimeTool } from "../tools/custom-tools.js";

export async function buildAgent(mcpTools: any[] = []) {
  return createAgent({
    name: "CLIExample",
    instructions:
      "You are an autonomous AI Agent equipped with tools (${toolNamesList}). Perform user requests deterministically by invoking your available tools.",
    providerOptions: providerConfig,
    tools: [...[systemTimeTool], ...mcpTools],
    verbose: true,
  });
}
