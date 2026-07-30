import assert from "node:assert";
import { describe, it } from "node:test";
import { Mem0Store } from "../src/memory/adapters/mem0-store.js";
import { createVectorStore } from "../src/memory/factory.js";

describe("Mem0 Memory Adapter Test Suite", () => {
  it("createVectorStore instantiates Mem0Store when type is 'mem0'", () => {
    const store = createVectorStore({
      type: "mem0",
      apiKey: "m0-test-key",
      url: "https://api.mem0.ai/v1",
    });
    assert.ok(store instanceof Mem0Store);
  });

  it("Mem0Store sends HTTP requests to Mem0 REST API endpoints", async () => {
    const fetchCalls: Array<{ url: string; method: string; body?: any }> = [];

    // Mock global fetch
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      fetchCalls.push({ url: urlStr, method: init?.method || "GET", body });

      if (urlStr.includes("/memories/search/")) {
        return new Response(
          JSON.stringify([
            { id: "m0-1", memory: "User prefers dark mode and TypeScript", score: 0.95 },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(JSON.stringify({ message: "Memory created successfully" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    try {
      const mem0 = new Mem0Store({
        apiKey: "m0-secret-token",
        userId: "user-123",
        agentId: "agent-abc",
      });

      const ids = await mem0.addDocuments([
        { id: "doc-1", text: "User prefers dark mode and TypeScript" },
      ]);
      assert.strictEqual(ids.length, 1);
      assert.strictEqual(ids[0], "doc-1");

      const results = await mem0.similaritySearch("What are the user preferences?");
      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].document.text, "User prefers dark mode and TypeScript");
      assert.strictEqual(results[0].score, 0.95);

      assert.strictEqual(fetchCalls.length, 2);
      assert.ok(fetchCalls[0].url.includes("/memories/"));
      assert.strictEqual(fetchCalls[0].body.user_id, "user-123");
      assert.strictEqual(fetchCalls[0].body.agent_id, "agent-abc");

      assert.ok(fetchCalls[1].url.includes("/memories/search/"));
      assert.strictEqual(fetchCalls[1].body.query, "What are the user preferences?");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
