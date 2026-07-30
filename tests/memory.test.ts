import assert from "node:assert";
import { describe, it } from "node:test";
import {
  HeuristicTokenEstimator,
  InMemoryVectorStore,
  MemoryShortTermStore,
  ShortTermMemory,
  WorkingMemory,
  createAgent,
} from "../src/index.js";
import type { LLMMessage, LLMProvider } from "../src/providers/base.js";

// Mock provider for testing
const mockProvider: LLMProvider = {
  name: "MockProvider",
  model: "mock-model",
  async generate() {
    return {
      message: { role: "assistant", content: "Mock response" },
      finish_reason: "stop",
    };
  },
  async *stream() {
    yield { delta: { content: "Mock response" }, finish_reason: "stop" };
  },
};

describe("HeuristicTokenEstimator", () => {
  const estimator = new HeuristicTokenEstimator();

  it("estimates text tokens accurately", () => {
    assert.strictEqual(estimator.estimateTokens(""), 0);
    assert.strictEqual(estimator.estimateTokens("hello world"), 3); // 11 chars / 4 -> 3
  });

  it("estimates message array tokens including overhead", () => {
    const messages: LLMMessage[] = [
      { role: "system", content: "You are a helpful AI." },
      { role: "user", content: "Hello!" },
    ];
    const tokens = estimator.estimateMessagesTokens(messages);
    assert.ok(tokens > 10);
  });
});

describe("WorkingMemory", () => {
  it("truncates oversized tool result outputs", () => {
    const wm = new WorkingMemory({ maxToolResultLength: 100 });
    const hugeOutput = "A".repeat(500);

    const result = wm.prepareMessages({
      messages: [
        { role: "user", content: "Run tool" },
        { role: "tool", name: "test_tool", tool_call_id: "call_1", content: hugeOutput },
      ],
      maxTokens: 1000,
    });

    assert.ok(
      typeof result[1].content === "string" &&
        result[1].content.includes("[Output truncated: 410 characters omitted]"),
    );
  });

  it("compacts old messages while keeping system prompt intact", () => {
    const wm = new WorkingMemory({
      maxContextTokens: 40,
      preserveSystemPrompt: true,
    });

    const messages: LLMMessage[] = [
      { role: "system", content: "System Instructions" },
      { role: "user", content: "Turn 1 request" },
      { role: "assistant", content: "Turn 1 answer" },
      { role: "user", content: "Turn 2 request" },
      { role: "assistant", content: "Turn 2 answer" },
      { role: "user", content: "Turn 3 request" },
    ];

    const compacted = wm.prepareMessages({ messages });

    // System prompt must be preserved
    assert.strictEqual(compacted[0].role, "system");
    assert.strictEqual(compacted[0].content, "System Instructions");

    // Most recent turn must be preserved
    assert.strictEqual(compacted[compacted.length - 1].content, "Turn 3 request");
    assert.ok(compacted.length < messages.length);
  });

  it("preserves tool-call pair integrity during truncation", () => {
    const wm = new WorkingMemory({
      maxContextTokens: 60,
      preserveSystemPrompt: true,
    });

    const messages: LLMMessage[] = [
      { role: "system", content: "System Prompt" },
      { role: "user", content: "Calculate math" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_abc",
            type: "function",
            function: { name: "add", arguments: '{"a":1,"b":2}' },
          },
        ],
      },
      {
        role: "tool",
        name: "add",
        tool_call_id: "call_abc",
        content: "3",
      },
      { role: "user", content: "Next question please" },
    ];

    const compacted = wm.prepareMessages({ messages });

    // Check if assistant tool call and tool result are kept together
    const assistantIndex = compacted.findIndex(
      (m) =>
        m.role === "assistant" && m.tool_calls && m.tool_calls.some((tc) => tc.id === "call_abc"),
    );
    const toolIndex = compacted.findIndex(
      (m) => m.role === "tool" && m.tool_call_id === "call_abc",
    );

    if (assistantIndex !== -1) {
      assert.notStrictEqual(toolIndex, -1);
      assert.strictEqual(toolIndex, assistantIndex + 1);
    } else {
      assert.strictEqual(toolIndex, -1);
    }
  });
});

describe("ShortTermMemory", () => {
  it("performs basic CRUD and TTL expiration", async () => {
    const store = new MemoryShortTermStore();
    const stm = new ShortTermMemory(store);

    await stm.set("user_id", 12345);
    assert.strictEqual(await stm.get("user_id"), 12345);

    // Test TTL expiration
    await stm.set("temp_token", "abc", 10); // 10ms TTL
    assert.strictEqual(await stm.get("temp_token"), "abc");

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.strictEqual(await stm.get("temp_token"), undefined);
  });

  it("handles namespaces isolation", async () => {
    const store = new MemoryShortTermStore();
    const session1 = new ShortTermMemory(store, "session_1");
    const session2 = new ShortTermMemory(store, "session_2");

    await session1.set("step", 1);
    await session2.set("step", 2);

    assert.strictEqual(await session1.get("step"), 1);
    assert.strictEqual(await session2.get("step"), 2);

    const keys1 = await session1.keys();
    assert.deepStrictEqual(keys1, ["step"]);
  });
});

describe("InMemoryVectorStore & Agent Episodic Memory", () => {
  it("indexes and retrieves documents by cosine similarity", async () => {
    const vectorStore = new InMemoryVectorStore();

    await vectorStore.addDocuments([
      {
        id: "doc1",
        text: "JavaScript and TypeScript AI agent framework development",
        metadata: { category: "tech" },
      },
      {
        id: "doc2",
        text: "Baking sourdough bread at home recipe guide",
        metadata: { category: "food" },
      },
      {
        id: "doc3",
        text: "Building autonomous LLM agents with tool calling",
        metadata: { category: "tech" },
      },
    ]);

    const results = await vectorStore.similaritySearch("AI agent framework", 2);

    assert.strictEqual(results.length, 2);
    assert.notStrictEqual(results[0].document.id, "doc2");
    assert.ok(results[0].score > 0);
  });

  it("filters search results by metadata", async () => {
    const vectorStore = new InMemoryVectorStore();

    await vectorStore.addDocuments([
      { id: "doc1", text: "AI agent security", metadata: { topic: "security" } },
      { id: "doc2", text: "AI agent memory", metadata: { topic: "memory" } },
    ]);

    const results = await vectorStore.similaritySearch("AI agent", 5, { topic: "memory" });
    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].document.id, "doc2");
  });

  it("agent remember and recall shortcuts", async () => {
    const vectorStore = new InMemoryVectorStore();
    const agent = createAgent({
      provider: mockProvider,
      vectorStore,
    });

    const docId = await agent.remember("User prefers concise bullet points in code explanations.", {
      key: "pref",
    });
    assert.ok(docId !== undefined);

    const recallResults = await agent.recall("user preferences");
    assert.ok(recallResults.length > 0);
    assert.ok(recallResults[0].document.text.includes("concise bullet points"));
  });
});
