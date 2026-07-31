import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

// Define custom calculation tool
const calculatorTool = defineTool({
  name: "calculator",
  description: "Performs basic mathematical operations (add, subtract, multiply, divide)",
  parameters: z.object({
    operation: z
      .enum(["add", "subtract", "multiply", "divide"])
      .describe("The operation to perform"),
    a: z.number().describe("First number"),
    b: z.number().describe("Second number"),
  }),
  execute: async ({ operation, a, b }) => {
    switch (operation) {
      case "add":
        return a + b;
      case "subtract":
        return a - b;
      case "multiply":
        return a * b;
      case "divide":
        return b !== 0 ? a / b : "Error: Division by zero";
    }
  },
});

// System time tool
const systemTimeTool = defineTool({
  name: "get_system_time",
  description: "Gets current system time",
  parameters: z.object({}),
  execute: async () => {
    return {
      time: new Date().toISOString(),
    };
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Basic Agent Example ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "[Notice] No API key detected. Set NEXMON_API_KEY=your_key to run against live LLM endpoints.",
    );
    console.log(
      "You can also point to local models like Ollama by setting NEXMON_BASE_URL=http://localhost:11434/v1.",
    );
    return;
  }

  const provider = new Provider({
    baseUrl,
    apiKey,
    model,
  });

  const agent = createAgent({
    name: "MathAssistant",
    instructions: "You are a helpful math and time assistant agent.",
    provider,
    tools: [calculatorTool, systemTimeTool],
  });

  console.log("Running live agent prompt: 'What is 12 * 4?'...");
  const result = await agent.run({
    prompt: "What is 12 * 4 and 64 * 86 and tell what is the time in italy as of now?",
    verbose: true,
  });

  console.log("\nAgent Final Output:\n", result.text);
}

main().catch(console.error);
