import assert from "node:assert";
import { describe, test } from "node:test";
import { z } from "zod";
import { createAgent } from "../../src/index.js";
import { MockLLMProvider } from "../../src/providers/mock.js";

describe("Agent Engine - Advanced Features", () => {
  test("Structured Output loops and parses correctly", async () => {
    // We'll mock the provider to first return invalid JSON, then valid JSON
    let callCount = 0;
    const mockProvider = new MockLLMProvider();
    mockProvider.generate = async (options) => {
      callCount++;
      if (callCount === 1) {
        return {
          message: { role: "assistant", content: "Not JSON at all!" },
          finish_reason: "stop",
        };
      }
      return {
        message: { role: "assistant", content: JSON.stringify({ name: "Alice", age: 30 }) },
        finish_reason: "stop",
      };
    };

    const agent = createAgent({
      name: "TestAgent",
      provider: mockProvider,
      responseSchema: z.object({
        name: z.string(),
        age: z.number(),
      }),
    });

    const result = await agent.run("Hello");

    // First it returned invalid JSON, so it should have looped to self-heal
    assert.strictEqual(callCount, 2, "Agent should have retried due to invalid JSON");

    // The final result should be the stringified valid JSON
    const parsed = JSON.parse(result.text);
    assert.strictEqual(parsed.name, "Alice");
    assert.strictEqual(parsed.age, 30);
  });

  test("Streaming yields correct final text", async () => {
    const mockProvider = new MockLLMProvider();
    mockProvider.stream = async function* (options) {
      yield { delta: { role: "assistant", content: "Hello " } };
      yield { delta: { content: "world" } };
      yield { delta: {}, finish_reason: "stop" };
    };

    const agent = createAgent({
      name: "StreamAgent",
      provider: mockProvider,
    });

    const result = await agent.run({ prompt: "Hi", stream: true });
    assert.strictEqual(
      result.text,
      "Hello world",
      "Agent should accumulate streamed text correctly",
    );
  });
});
