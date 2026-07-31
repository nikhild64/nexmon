import { buildAgent } from "./agent/agent.js";

async function main() {
  console.log("[NEXMON] Starting Production AI Agent...");

  const agent = await buildAgent();

  console.log("Agent initialized successfully. Executing task...");
  const result = await agent.run("Hello Agent, report status.", {});
  console.log("\n\nAgent Response:", result.text);
}

main().catch((err) => {
  console.error("Fatal Error:", err);
  process.exit(1);
});
