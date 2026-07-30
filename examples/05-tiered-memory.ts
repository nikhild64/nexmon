import { z } from "zod";
import {
  InMemoryVectorStore,
  OpenAICompatibleProvider,
  ShortTermMemory,
  WorkingMemory,
  createAgent,
  defineTool,
  loadEnv,
} from "../src/index.js";

// Custom search tool
const databaseTool = defineTool({
  name: "db_lookup",
  description: "Looks up database records by query key",
  parameters: z.object({
    key: z.string().describe("The key to query"),
  }),
  execute: async ({ key }) => {
    return {
      key,
      status: "active",
      records: Array.from({ length: 5 }, (_, i) => ({
        id: `rec_${i}`,
        detail: `Record data entry item #${i} for key '${key}' in system storage.`,
      })),
    };
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Phase 4: Tiered Memory Infrastructure Example ===\n");

  // 1. Initialize Tier 1: Working Memory (Token Budget & Compaction)
  const workingMemory = new WorkingMemory({
    maxContextTokens: 1024,
    compactionStrategy: "sliding_window",
    maxToolResultLength: 500, // Truncate outputs over 500 chars
    preserveSystemPrompt: true,
  });

  // 2. Initialize Tier 2: Short-Term Memory (Session KV Store)
  const shortTermMemory = new ShortTermMemory(undefined, "session_user_42");
  await shortTermMemory.set("user_name", "Nikhil");
  await shortTermMemory.set("user_preferred_format", "bullet_points");
  console.log("--> Tier 2 Short-Term Memory Initialized:");
  console.log("    user_name:", await shortTermMemory.get("user_name"));
  console.log("    user_preferred_format:", await shortTermMemory.get("user_preferred_format"));

  // 3. Initialize Tier 3: Vector Memory (Episodic Store)
  const vectorStore = new InMemoryVectorStore();
  console.log("\n--> Tier 3 Vector Memory (Episodic Store) Initialized");

  // Pre-populate vector memory with past episodic knowledge
  await vectorStore.addDocuments([
    {
      id: "fact_1",
      text: "The infrastructure production database cluster is primary-us-east-1.",
      metadata: { department: "ops" },
    },
    {
      id: "fact_2",
      text: "Deployments are strictly scheduled on Tuesday and Thursday mornings.",
      metadata: { department: "engineering" },
    },
  ]);

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "\n[Notice] No API key detected (NEXMON_API_KEY). Running Memory demonstration directly...",
    );

    // Demonstrate vector recall directly
    const recallResults = await vectorStore.similaritySearch("database cluster location", 1);
    console.log("\n[Direct Vector Recall Result]:");
    console.log("Query: 'database cluster location'");
    console.log(
      "Retrieved Doc:",
      recallResults[0]?.document.text,
      `(Score: ${recallResults[0]?.score.toFixed(3)})`,
    );

    // Demonstrate working memory message preparation
    const dummyMessages = [
      { role: "system" as const, content: "Agent Instructions" },
      { role: "user" as const, content: "Run db query" },
      {
        role: "tool" as const,
        name: "db_lookup",
        tool_call_id: "call_1",
        content: "X".repeat(2000),
      },
    ];
    const prepared = workingMemory.prepareMessages({ messages: dummyMessages });
    console.log("\n[Working Memory Truncation Result]:");
    console.log("Tool content length before:", 2000);
    console.log("Tool content length after:", prepared[2].content?.length);
    console.log("Truncated snippet:\n", prepared[2].content);
    return;
  }

  const provider = new OpenAICompatibleProvider({
    baseUrl,
    apiKey,
    model,
  });

  const agent = createAgent({
    name: "MemoryAwareAgent",
    instructions:
      "You are an AI assistant equipped with Tiered Memory (Working, Short-Term, Vector).",
    provider,
    tools: [databaseTool],
    workingMemory,
    shortTermMemory,
    vectorStore,
  });

  // Store new episodic fact
  await agent.remember("Agent session initialized for project nexmon v0.0.1.", {
    category: "session",
  });

  console.log("\nRecall test from Agent:");
  const recallResults = await agent.recall("nexmon version", 1);
  console.log("Recalled:", recallResults[0]?.document.text);

  console.log("\nRunning Agent Prompt...");
  const result = await agent.run(
    "Please lookup database record 'users' and summarize what you find.",
  );

  console.log("\nAgent Final Output:\n", result.text);
}

main().catch(console.error);
