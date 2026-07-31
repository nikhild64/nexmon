import type { AgentEvent } from "../src/events/types.js";
import { MemoryEventStore, createAgent, loadEnv } from "../src/index.js";

loadEnv();

async function run() {
  if (!process.env.NEXMON_API_KEY) {
    console.log(
      "[Notice] No API key detected. Set NEXMON_API_KEY=your_key in .env to run against live LLM endpoints.",
    );
    return;
  }

  const eventStore = new MemoryEventStore();

  const agent = createAgent({
    name: "StreamingAgent",
    model: process.env.NEXMON_MODEL || "gpt-4o-mini",
    instructions: "You are a poetic assistant. Reply with a short poem about the requested topic.",
    eventStore,
  });

  const runId = "stream-run-1";
  console.log("Starting streaming agent run...\n");

  // We can attach a listener to the event store to intercept text_streamed events
  const originalAppend = eventStore.append.bind(eventStore);
  eventStore.append = async (event: AgentEvent) => {
    if (event.type === "text_streamed") {
      process.stdout.write(event.payload.textDelta);
    }
    await originalAppend(event);
  };

  const result = await agent.run({
    prompt: "Write a short 4-line poem about the ocean.",
    stream: true,
    runId,
  });

  console.log("\n\n--- Run Completed ---");
  console.log(`Tokens used: ${result.usage.total_tokens}`);
  console.log(`Total duration: ${result.usage.totalDurationMs}ms`);
}

run().catch(console.error);
