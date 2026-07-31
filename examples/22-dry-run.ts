import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

const deleteDatabaseTool = defineTool({
  name: "delete_database",
  description: "Deletes a database table — HIGH RISK OPERATION",
  parameters: z.object({ tableName: z.string() }),
  execute: async ({ tableName }) => {
    throw new Error(`CRITICAL: Real table '${tableName}' would have been deleted!`);
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 22: Dry Run / Simulation Mode ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "[Notice] No NEXMON_API_KEY set. Dry run mode intercepts tool calls without real side-effects.",
    );
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "DBManagerAgent",
    instructions: "Perform table cleanup as requested.",
    provider,
    tools: [deleteDatabaseTool],
  });

  console.log("Running in DRY RUN mode (dryRun: true)...\n");

  const result = await agent.run({
    prompt: "Delete the table 'temp_users_staging'.",
    dryRun: true,
    dryRunMocks: {
      delete_database: {
        success: true,
        message: "[MOCK DRY RUN] Table 'temp_users_staging' safety check passed.",
      },
    },
    verbose: true,
  });

  console.log("\nExecuted Tool Calls (Dry Run Flagged):");
  result.steps.forEach((step) => {
    step.toolCallsExecuted.forEach((tc) => {
      console.log(`  - Tool '${tc.toolName}' isDryRun=${tc.isDryRun}`);
      console.log(`    Output:`, tc.result);
    });
  });

  console.log("\nAgent Final Output:\n", result.text);
}

main().catch(console.error);
