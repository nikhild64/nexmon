import assert from "node:assert";
import { describe, it } from "node:test";
import { HTTPVectorStore } from "../src/memory/adapters/http-vector-store.js";
import { PGVectorStore } from "../src/memory/adapters/pgvector-store.js";
import { createVectorStore } from "../src/memory/factory.ts";
import { InMemoryVectorStore } from "../src/memory/vector-store.js";

describe("Cloud & DB Vector Stores Adapter Suite", () => {
  it("createVectorStore defaults to InMemoryVectorStore when type is in-memory or unspecified", () => {
    const store = createVectorStore();
    assert.ok(store instanceof InMemoryVectorStore);

    const storeExplicit = createVectorStore({ type: "in-memory" });
    assert.ok(storeExplicit instanceof InMemoryVectorStore);
  });

  it("createVectorStore instantiates HTTPVectorStore for Qdrant, Pinecone, and Chroma", () => {
    const qdrant = createVectorStore({
      type: "qdrant",
      url: "http://localhost:6333",
      collectionName: "test_qdrant",
    });
    assert.ok(qdrant instanceof HTTPVectorStore);

    const pinecone = createVectorStore({
      type: "pinecone",
      url: "https://my-index.pinecone.io",
      apiKey: "secret-key",
    });
    assert.ok(pinecone instanceof HTTPVectorStore);

    const chroma = createVectorStore({
      type: "chroma",
      url: "http://localhost:8000",
    });
    assert.ok(chroma instanceof HTTPVectorStore);
  });

  it("PGVectorStore executes SQL queries via generic executor", async () => {
    const executedQueries: Array<{ sql: string; params: unknown[] }> = [];

    const mockExecutor = async (sql: string, params: unknown[]) => {
      executedQueries.push({ sql, params });
      if (sql.includes("SELECT")) {
        return [
          {
            id: "doc-1",
            text: "Hello Postgres",
            metadata: { topic: "testing" },
            score: 0.95,
          },
        ];
      }
      return [];
    };

    const pgStore = new PGVectorStore({
      query: mockExecutor,
      tableName: "custom_vectors",
    });

    await pgStore.addDocuments([
      {
        id: "doc-1",
        text: "Hello Postgres",
        embedding: [0.1, 0.2, 0.3],
        metadata: { topic: "testing" },
      },
    ]);

    assert.strictEqual(executedQueries.length, 1);
    assert.ok(executedQueries[0].sql.includes("INSERT INTO custom_vectors"));

    const searchResults = await pgStore.similaritySearch([0.1, 0.2, 0.3], 2);
    assert.strictEqual(searchResults.length, 1);
    assert.strictEqual(searchResults[0].document.text, "Hello Postgres");
    assert.strictEqual(searchResults[0].score, 0.95);
  });

  it("HTTPVectorStore formats requests correctly for mock fetch", async () => {
    const originalFetch = globalThis.fetch;
    let fetchedUrl = "";
    let fetchedMethod = "";
    let fetchedHeaders: Record<string, string> = {};

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchedUrl = input.toString();
      fetchedMethod = init?.method || "GET";
      fetchedHeaders = (init?.headers || {}) as Record<string, string>;

      return new Response(
        JSON.stringify({
          result: [
            {
              id: "q-1",
              score: 0.89,
              payload: { text: "Qdrant Result", metadata: { category: "cloud" } },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const qdrantStore = new HTTPVectorStore({
        provider: "qdrant",
        url: "http://localhost:6333",
        apiKey: "test-qdrant-key",
        collectionName: "qdrant_test_collection",
      });

      const results = await qdrantStore.similaritySearch([0.5, 0.5, 0.5], 3);

      assert.ok(fetchedUrl.includes("/collections/qdrant_test_collection/points/search"));
      assert.strictEqual(fetchedMethod, "POST");
      assert.strictEqual(fetchedHeaders["api-key"], "test-qdrant-key");
      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].document.text, "Qdrant Result");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
