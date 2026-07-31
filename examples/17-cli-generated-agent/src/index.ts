import { buildAgent } from "./agent/agent.js";
import { config } from "./config/env.js";

async function main() {
  console.log("[NEXMON] Starting Production AI Agent...");

  if (!config.apiKey) {
    console.log(
      "[Notice] No API key detected. Set NEXMON_API_KEY=your_key in .env to run live LLM execution.",
    );
    return;
  }

  const agent = await buildAgent();

  console.log("Agent initialized successfully. Executing task...");
  const result = await agent.run("Hello Agent, report status.");
  console.log("\n\nAgent Response:", result.text);
}

main().catch((err) => {
  console.error("Fatal Error:", err);
  process.exit(1);
});
