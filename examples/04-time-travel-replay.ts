import { z } from "zod";
import {
  Agent,
  MemoryEventStore,
  OpenAICompatibleProvider,
  defineTool,
  loadEnv,
} from "../src/index.js";
import type { LLMProvider, LLMResponse } from "../src/providers/base.js";

// Deterministic mock provider for offline running / testing
class MockLLMProvider implements LLMProvider {
  name = "mock";
  model = "mock-model";
  private responses: LLMResponse[];
  private callCount = 0;

  constructor(responses: LLMResponse[]) {
    this.responses = responses;
  }

  async generate(): Promise<LLMResponse> {
    const res = this.responses[this.callCount];
    this.callCount++;
    if (!res) {
      return {
        message: { role: "assistant", content: "Default mock response." },
        finish_reason: "stop",
      };
    }
    return res;
  }

  async *stream(): AsyncIterable<{
    delta: { role?: "system" | "user" | "assistant" | "tool"; content?: string };
    finish_reason?: string | null;
  }> {
    const res = await this.generate();
    yield {
      delta: {
        role: res.message.role,
        content: res.message.content || undefined,
      },
      finish_reason: res.finish_reason,
    };
  }
}

async function main() {
  loadEnv();
  console.log("=== Nexmon Phase 3: Event Sourcing & Time-Travel Debugging Demo ===\n");

  const searchTool = defineTool({
    name: "search_database",
    description: "Search internal database for records",
    parameters: z.object({ query: z.string().describe("Search query string") }),
    execute: async ({ query }) => `[Found 3 records for '${query}': Rec-101, Rec-102, Rec-103]`,
  });

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  let provider: LLMProvider;

  if (apiKey) {
    console.log(
      `[Config] Using live LLM Provider (${model}) with base URL: ${baseUrl || "default"}`,
    );
    provider = new OpenAICompatibleProvider({
      apiKey,
      baseUrl,
      model,
    });
  } else {
    console.log(
      "[Notice] No NEXMON_API_KEY detected in env. Using MockLLMProvider for offline execution.\n",
    );
    provider = new MockLLMProvider([
      {
        message: {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_search_1",
              type: "function",
              function: {
                name: "search_database",
                arguments: JSON.stringify({ query: "pending orders" }),
              },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
      {
        message: {
          role: "assistant",
          content: "I searched the database and found 3 pending orders: Rec-101, Rec-102, Rec-103.",
        },
        finish_reason: "stop",
      },
      {
        message: {
          role: "assistant",
          content: "Rewound to Step 1: Processing revised request with high urgency context.",
        },
        finish_reason: "stop",
      },
    ]);
  }

  const eventStore = new MemoryEventStore();
  const runId = "run_time_travel_demo";

  const agent = new Agent({
    name: "AuditAgent",
    provider,
    tools: [searchTool],
    eventStore,
  });

  console.log("▶ Step 1: Running initial agent execution...");
  const initialResult = await agent.run({
    runId,
    prompt: "Check pending orders in database.",
  });

  console.log(
    `✓ Run finished with status '${initialResult.status}'. Run ID: ${initialResult.runId}`,
  );
  console.log(`✓ Agent Response: "${initialResult.text}"\n`);

  console.log("▶ Step 2: Extracting immutable Event Log from EventStore...");
  const events = await eventStore.getEvents(runId);
  console.log(`✓ Recorded ${events.length} events in EventStore:`);
  for (const event of events) {
    const stepStr = event.stepNumber !== undefined ? ` [Step ${event.stepNumber}]` : "";
    console.log(`  - [${new Date(event.timestamp).toISOString()}]${stepStr} Event: ${event.type}`);
  }

  console.log(
    "\n▶ Step 3: Time-Travel Rewind -> Rewinding to Step 1 and executing alternate branch...",
  );
  const rewindResult = await agent.resumeFromStore({
    runId,
    stepNumber: 1,
    eventStore,
    extraPrompt: "CRITICAL UPDATE: Filter results by high urgency only.",
  });

  console.log(`✓ Time-Travel branch completed with status '${rewindResult.status}'.`);
  console.log(`✓ Rewound Agent Response: "${rewindResult.text}"\n`);

  console.log("=== Demo Completed Successfully ===");
}

main().catch((err) => {
  console.error("Demo failed:", err);
  process.exit(1);
});
