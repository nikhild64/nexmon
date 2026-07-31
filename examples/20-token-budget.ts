import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

const dummyTool = defineTool({
  name: "search_database",
  description: "Searches database",
  parameters: z.object({ query: z.string() }),
  execute: async ({ query }) => ({ results: [`Result for ${query}`] }),
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 20: Token Budget Enforcement ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log("[Notice] No NEXMON_API_KEY set. Demonstrating Token Budget configuration:");
    console.log(
      "tokenBudget: { maxPromptTokens: 50, maxCompletionTokens: 50, maxTotalTokens: 100 }",
    );
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "BudgetConstrainedAgent",
    instructions: "Answer user queries concisely.",
    provider,
    tools: [dummyTool],
    tokenBudget: {
      maxTotalTokens: 80, // Low budget limit for demonstration
    },
  });

  const result = await agent.run({
    prompt:
      "Provide a detailed essay about quantum computing, relativity, black holes, and string theory.",
    verbose: true,
  });

  console.log(`\nRun Status: ${result.status}`);
  console.log(`Tokens Used: ${result.usage.total_tokens} (Limit: 80)`);
  if (result.status === "budget_exceeded") {
    console.log("[SUCCESS] Token budget safety limit was triggered gracefully!");
  }
}

main().catch(console.error);
