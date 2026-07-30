import { describe, it } from "node:test";
import assert from "node:assert";
import { createAgent, type LLMProvider } from "../src/index.js";

class TestChatProvider implements LLMProvider {
  name = "TestChatProvider";
  model = "test-model";
  private responses: string[];

  constructor(responses: string[]) {
    this.responses = responses;
  }

  async generate() {
    const text = this.responses.shift() || "Default test response";
    return {
      message: { role: "assistant" as const, content: text },
      finish_reason: "stop",
    };
  }

  async *stream() {
    yield { delta: { content: "Default test response" }, finish_reason: "stop" };
  }
}

describe("Agent Stateful Conversational Chat Mode (agent.chat)", () => {
  it("maintains conversation history across agent.chat turns", async () => {
    const mockProvider = new TestChatProvider([
      "Hello! I am ready to assist.",
      "I remember your previous turn.",
    ]);

    const agent = createAgent({
      name: "ChatAgent",
      provider: mockProvider,
    });

    assert.strictEqual(agent.getChatHistory().length, 0);

    // Turn 1
    const res1 = await agent.chat("Hi there!");
    assert.strictEqual(res1.text, "Hello! I am ready to assist.");
    assert.ok(agent.getChatHistory().length > 0);

    // Turn 2
    const res2 = await agent.chat("What do you remember?");
    assert.strictEqual(res2.text, "I remember your previous turn.");
    assert.ok(agent.getChatHistory().length > 2);
  });

  it("resets conversation history when clearChat() is invoked", async () => {
    const mockProvider = new TestChatProvider(["First turn response"]);

    const agent = createAgent({
      name: "ResetAgent",
      provider: mockProvider,
    });

    await agent.chat("Turn 1 prompt");
    assert.ok(agent.getChatHistory().length > 0);

    agent.clearChat();
    assert.strictEqual(agent.getChatHistory().length, 0);
  });
});
