import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

const sampleTool = defineTool({
  name: "get_weather",
  description: "Gets weather for a location",
  parameters: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, temperature: "22°C", condition: "Sunny" }),
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 21: Real-time onEvent Streaming ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log("[Notice] No NEXMON_API_KEY set. Demonstrating onEvent handler configuration.");
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "WeatherAgent",
    instructions: "Check weather for requested city.",
    provider,
    tools: [sampleTool],
  });

  console.log("Listening to live events via onEvent hook:\n");

  const result = await agent.run({
    prompt: "What is the weather in Tokyo?",
    onEvent: (event) => {
      console.log(`⚡ [EVENT] ${event.type} (seq ${event.sequence})`);
      if (event.type === "tool_call_requested") {
        console.log(`   └─ Tool: ${event.payload.toolName}, Args: ${event.payload.args}`);
      } else if (event.type === "tool_call_executed") {
        console.log(`   └─ Result:`, event.payload.result);
      }
    },
  });

  console.log("\nFinal Response:\n", result.text);
}

main().catch(console.error);
