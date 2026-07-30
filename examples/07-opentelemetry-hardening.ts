import { z } from "zod";
import { createAgent } from "../src/core/agent.js";
import { MockLLMProvider } from "../src/providers/mock.js";
import {
  InMemoryTelemetry,
  calculateCost,
  createTelemetry,
  registerModelPricing,
} from "../src/telemetry/index.js";
import { createTool } from "../src/tools/index.js";

async function main() {
  console.log("=== Phase 6 Example: OpenTelemetry & Production Hardening ===");

  // 1. Custom Model Pricing Registration
  registerModelPricing("custom-fast-llm", 0.0002, 0.0008);

  const costSample = calculateCost("custom-fast-llm", {
    prompt_tokens: 1500,
    completion_tokens: 500,
  });

  console.log("\n[Cost Calculation Test]");
  console.log("Prompt Tokens: 1,500 | Completion Tokens: 500");
  console.log(
    `Calculated Cost: $${costSample.totalCostUsd} USD (Prompt: $${costSample.promptCostUsd}, Completion: $${costSample.completionCostUsd})`,
  );

  // 2. Setup Telemetry Collectors
  const inMemoryTelemetry = new InMemoryTelemetry();
  const otelTracer = createTelemetry({ serviceName: "nexmon-hardening-demo" });

  // 3. Define Tools
  const getWeatherTool = createTool({
    name: "get_weather",
    description: "Fetches weather information for a city.",
    parameters: z.object({ city: z.string() }),
    execute: async ({ city }) => {
      return `The current weather in ${city} is 72°F and sunny.`;
    },
  });

  // 4. Setup Mock LLM Provider
  const mockProvider = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "Checking weather...",
        tool_calls: [
          {
            id: "call_weather_1",
            type: "function",
            function: {
              name: "get_weather",
              arguments: JSON.stringify({ city: "San Francisco" }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
    {
      message: {
        role: "assistant",
        content: "The weather in San Francisco is 72°F and sunny.",
      },
      finish_reason: "stop",
    },
  ]);

  // 5. Initialize Agent with Telemetry
  const agent = createAgent({
    name: "TelemetryAuditedAgent",
    provider: mockProvider,
    tools: [getWeatherTool],
    telemetry: inMemoryTelemetry,
  });

  console.log("\n[Agent Run Execution]");
  const result = await agent.run("What is the weather in San Francisco?");

  console.log(`Status: ${result.status}`);
  console.log(`Final Response: "${result.text}"`);
  console.log(`Total Tokens Used: ${result.usage.total_tokens}`);
  console.log(`Estimated Cost: $${result.usage.estimatedCostUsd} USD`);
  console.log(`Execution Duration: ${result.usage.totalDurationMs} ms`);

  // 6. Inspect Collected Spans
  console.log("\n[Telemetry Spans Summary]");
  const metrics = inMemoryTelemetry.getMetrics();
  console.log(`Run Count: ${metrics.runCount}`);
  console.log(`Step Count: ${metrics.stepCount}`);
  console.log(`LLM Calls: ${metrics.llmCallCount}`);
  console.log(`Tool Executions: ${metrics.toolCallCount}`);

  console.log("\nRecorded Spans:");
  for (const span of inMemoryTelemetry.spans) {
    console.log(` - Span [${span.name}] (Status: ${span.status}) TraceId: ${span.context.traceId}`);
  }

  await otelTracer.shutdown();
  await inMemoryTelemetry.shutdown();
  console.log("\n=== Phase 6 Demonstration Finished Successfully ===");
}

main().catch((err) => {
  console.error("Error running Phase 6 example:", err);
  process.exit(1);
});
