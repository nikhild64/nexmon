import { z } from "zod";
import { OpenAICompatibleProvider, createAgent, defineTool, loadEnv } from "../src/index.js";

// Echo tool definition
const echoTool = defineTool({
  name: "echo_message",
  description: "Echoes a message back with metadata",
  parameters: z.object({
    message: z.string().describe("The message to echo"),
  }),
  execute: async ({ message }) => {
    return { echo: message, timestamp: new Date().toISOString() };
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Custom BaseURL Agent Example ===");

  // Configuration from Environment or defaults
  const customBaseUrl = process.env.NEXMON_BASE_URL || "http://localhost:11434/v1";
  const apiKey = process.env.NEXMON_API_KEY;

  console.log(`\n1. Connecting to custom endpoint: ${customBaseUrl}`);

  // Provider instance using NEXMON_BASE_URL and NEXMON_API_KEY
  const customProvider = new OpenAICompatibleProvider({
    baseUrl: customBaseUrl,
    apiKey,
    model: process.env.NEXMON_MODEL || "llama3.2",
  });

  const agent = createAgent({
    name: "CustomEndpointAgent",
    instructions: "You are running on a custom LLM endpoint.",
    provider: customProvider,
    tools: [echoTool],
  });

  try {
    console.log("Sending prompt to endpoint...");
    const result = await agent.run("Please echo: Hello Nexmon");
    console.log("Output:", result.text);
  } catch (error) {
    console.log(
      `[Notice] Could not reach endpoint at ${customBaseUrl}. (Ensure target LLM server or Ollama is running)`,
    );
    console.log(`Error details: ${error instanceof Error ? error.message : String(error)}`);
  }
}

main().catch(console.error);
