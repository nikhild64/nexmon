import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

const calculatorTool = defineTool({
  name: "calculator",
  description: "Basic calculator",
  parameters: z.object({ a: z.number(), b: z.number() }),
  execute: async ({ a, b }) => a + b,
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 23: Automatic Prompt Caching ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log("[Notice] No NEXMON_API_KEY set. Demonstrating promptCaching configuration:");
    console.log("promptCaching: true injects ephemeral cache markers into system messages.");
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "CachedAgent",
    instructions:
      "You are a specialized financial assistant with extensive instructions for calculation.",
    provider,
    tools: [calculatorTool],
    promptCaching: true, // Enables cache_control: { type: "ephemeral" } on system prompts
  });

  const result = await agent.run({
    prompt: "Calculate 150 + 450",
    verbose: true,
  });

  console.log("\nAgent Response:\n", result.text);
}

main().catch(console.error);
