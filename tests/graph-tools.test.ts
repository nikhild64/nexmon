import assert from "node:assert";
import { describe, it } from "node:test";
import { createGraphStore } from "../src/graph/factory.js";
import {
  Neo4jGraphStore,
  normalizeNeo4jHttpUrl,
  parseNeo4jConnection,
} from "../src/graph/neo4j.js";
import type { GraphQueryHandler } from "../src/graph/types.js";
import {
  createCypherQueryTool,
  createGraphSchemaTool,
  createGraphTools,
} from "../src/tools/standard/graph.js";

describe("Neo4j Graph Support Suite", () => {
  describe("URL normalization", () => {
    it("converts bolt:// and neo4j:// schemes with default Bolt ports to HTTP API URLs", () => {
      assert.strictEqual(normalizeNeo4jHttpUrl("bolt://localhost:7687"), "http://localhost:7474");
      assert.strictEqual(normalizeNeo4jHttpUrl("neo4j://localhost:7687"), "http://localhost:7474");
      assert.strictEqual(normalizeNeo4jHttpUrl("bolt://localhost"), "http://localhost:7474");
      assert.strictEqual(normalizeNeo4jHttpUrl("neo4j://localhost"), "http://localhost:7474");
    });

    it("maps TLS Bolt schemes to https and the 7473 port", () => {
      assert.strictEqual(
        normalizeNeo4jHttpUrl("bolt+s://localhost:7687"),
        "https://localhost:7473",
      );
      assert.strictEqual(
        normalizeNeo4jHttpUrl("neo4j+s://localhost:7687"),
        "https://localhost:7473",
      );
      assert.strictEqual(normalizeNeo4jHttpUrl("bolt+s://localhost"), "https://localhost:7473");
    });

    it("keeps http(s) URLs unchanged and strips trailing slashes", () => {
      assert.strictEqual(normalizeNeo4jHttpUrl("http://localhost:7474"), "http://localhost:7474");
      assert.strictEqual(
        normalizeNeo4jHttpUrl("https://db.xyz.neo4j.io/"),
        "https://db.xyz.neo4j.io",
      );
      assert.strictEqual(normalizeNeo4jHttpUrl("http://localhost:7474/"), "http://localhost:7474");
    });

    it("accepts bare host:port and embedded credentials", () => {
      assert.strictEqual(normalizeNeo4jHttpUrl("localhost:7474"), "http://localhost:7474");
      const conn = parseNeo4jConnection("bolt://neo4j:secret@localhost:7687");
      assert.strictEqual(conn.baseUrl, "http://localhost:7474");
      assert.strictEqual(conn.username, "neo4j");
      assert.strictEqual(conn.password, "secret");
    });
  });

  describe("Neo4jGraphStore.query", () => {
    it("posts to the transactional HTTP endpoint with Basic auth and parses rows", async () => {
      const originalFetch = globalThis.fetch;
      let fetchedUrl = "";
      let fetchedMethod = "";
      let fetchedHeaders: Record<string, string> = {};
      let fetchedBody: {
        statements: Array<{ statement: string; parameters?: object; resultDataContents: string[] }>;
      } = { statements: [] };

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        fetchedUrl = input.toString();
        fetchedMethod = init?.method || "GET";
        fetchedHeaders = (init?.headers || {}) as Record<string, string>;
        fetchedBody = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            results: [
              {
                columns: ["n.name"],
                data: [{ row: ["Alice"] }, { row: ["Bob"] }],
              },
            ],
            errors: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      try {
        const store = new Neo4jGraphStore({
          url: "bolt://localhost:7687",
          username: "neo4j",
          password: "password",
          database: "movies",
        });

        const result = await store.query("MATCH (n:Person) RETURN n.name", { limit: 10 });

        assert.strictEqual(
          fetchedUrl,
          "http://localhost:7474/db/movies/tx/commit",
          "Should target the tx/commit endpoint with the configured database",
        );
        assert.strictEqual(fetchedMethod, "POST");
        assert.strictEqual(
          fetchedHeaders.Authorization,
          `Basic ${Buffer.from("neo4j:password").toString("base64")}`,
        );
        assert.strictEqual(fetchedBody.statements[0].statement, "MATCH (n:Person) RETURN n.name");
        assert.deepStrictEqual(fetchedBody.statements[0].parameters, { limit: 10 });
        assert.deepStrictEqual(fetchedBody.statements[0].resultDataContents, ["row"]);
        assert.strictEqual(result.columns[0], "n.name");
        assert.deepStrictEqual(result.rows, [["Alice"], ["Bob"]]);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("maps authentication failures to an actionable message", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response("Unauthorized", { status: 401 })) as typeof fetch;
      try {
        const store = new Neo4jGraphStore({
          url: "http://localhost:7474",
          username: "neo4j",
          password: "wrong",
        });
        await assert.rejects(
          store.query("RETURN 1"),
          /Authentication failed.*NEXMON_NEO4J_USERNAME/i,
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("surfaces Neo4j statement errors with code and message", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            results: [],
            errors: [
              {
                code: "Neo.ClientError.Schema.EquivalentSchemaRuleAlreadyExists",
                message: "An equivalent constraint already exists",
              },
            ],
          }),
          { status: 200 },
        )) as typeof fetch;
      try {
        const store = new Neo4jGraphStore({ url: "http://localhost:7474" });
        await assert.rejects(
          store.query("CREATE CONSTRAINT ..."),
          /Neo.ClientError.Schema.EquivalentSchemaRuleAlreadyExists.*already exists/s,
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("Neo4jGraphStore.schema", () => {
    it("collects labels, relationship types, and property keys", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        const statement = body.statements[0].statement;
        let rows: unknown[][] = [];
        let columns: string[] = [];
        if (statement === "CALL db.labels()") {
          columns = ["label"];
          rows = [["Movie"], ["Person"]];
        } else if (statement === "CALL db.relationshipTypes()") {
          columns = ["relationshipType"];
          rows = [["ACTED_IN"]];
        } else if (statement === "CALL db.propertyKeys()") {
          columns = ["propertyKey"];
          rows = [["born"], ["name"]];
        }
        return new Response(
          JSON.stringify({
            results: [{ columns, data: rows.map((row) => ({ row })) }],
            errors: [],
          }),
          { status: 200 },
        );
      }) as typeof fetch;
      try {
        const store = new Neo4jGraphStore({ url: "http://localhost:7474" });
        const schema = await store.schema();
        assert.deepStrictEqual(schema.labels, ["Movie", "Person"]);
        assert.deepStrictEqual(schema.relationshipTypes, ["ACTED_IN"]);
        assert.deepStrictEqual(schema.propertyKeys, ["born", "name"]);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("Graph tools", () => {
    const mockHandler: GraphQueryHandler = {
      query: async (cypher, params) => ({
        columns: ["name", "born"],
        rows: [
          ["Alice", 1990],
          ["Bob", 1985],
        ],
      }),
      schema: async () => ({
        labels: ["Person"],
        relationshipTypes: ["KNOWS"],
        propertyKeys: ["name", "born"],
      }),
    };

    it("cypher_query returns rows as labeled JSON via the handler", async () => {
      const tool = createCypherQueryTool(mockHandler);
      const res = await tool.execute({
        cypher: "MATCH (n:Person) RETURN n.name AS name, n.born AS born",
      });
      const parsed = JSON.parse(res);
      assert.strictEqual(parsed.length, 2);
      assert.strictEqual(parsed[0].name, "Alice");
      assert.strictEqual(parsed[0].born, 1990);
    });

    it("cypher_query returns [] for write statements without RETURN", async () => {
      const tool = createCypherQueryTool({
        query: async () => ({ columns: [], rows: [] }),
      });
      const res = await tool.execute({ cypher: "CREATE (n:Person {name: 'Alice'})" });
      assert.strictEqual(res, "[]");
    });

    it("cypher_query returns a friendly error without a handler and carries HIGH risk", async () => {
      const tool = createCypherQueryTool();
      const res = await tool.execute({ cypher: "MATCH (n) RETURN n" });
      assert.ok(res.includes("No GraphQueryHandler"));
      assert.strictEqual(tool.riskLevel, "HIGH");
    });

    it("approveWrites triggers approval only for write/schema statements", async () => {
      const tool = createCypherQueryTool(mockHandler, { approveWrites: true });
      const writeApproval = await tool.requiresApproval?.({
        cypher: "CREATE CONSTRAINT ... FOR (n:Person) REQUIRE n.name IS UNIQUE",
      });
      assert.strictEqual(writeApproval, true);
      const readApproval = await tool.requiresApproval?.({
        cypher: "MATCH (n:Person) RETURN n.name",
      });
      assert.strictEqual(readApproval, false);
    });

    it("graph_schema formats the current schema", async () => {
      const tool = createGraphSchemaTool(mockHandler);
      const res = await tool.execute({});
      assert.ok(res.includes("Labels: Person"));
      assert.ok(res.includes("Relationship Types: KNOWS"));
      assert.ok(res.includes("Property Keys: name, born"));
    });

    it("graph_schema returns a friendly error without a handler", async () => {
      const tool = createGraphSchemaTool();
      const res = await tool.execute({});
      assert.ok(res.includes("No GraphQueryHandler"));
    });

    it("createGraphTools returns [cypher_query, graph_schema]", () => {
      const [cypherTool, schemaTool] = createGraphTools(mockHandler);
      assert.strictEqual(cypherTool.name, "cypher_query");
      assert.strictEqual(schemaTool.name, "graph_schema");
    });
  });

  describe("createGraphStore factory", () => {
    function deleteEnvVar(key: string) {
      delete process.env[key];
    }

    it("resolves configuration from NEXMON_NEO4J_* environment variables", () => {
      const prev = {
        url: process.env.NEXMON_NEO4J_URL,
        username: process.env.NEXMON_NEO4J_USERNAME,
        password: process.env.NEXMON_NEO4J_PASSWORD,
        database: process.env.NEXMON_NEO4J_DATABASE,
      };
      process.env.NEXMON_NEO4J_URL = "bolt://localhost:7687";
      process.env.NEXMON_NEO4J_USERNAME = "neo4j";
      process.env.NEXMON_NEO4J_PASSWORD = "secret";
      process.env.NEXMON_NEO4J_DATABASE = "mydb";
      try {
        const store = createGraphStore();
        assert.ok(store instanceof Neo4jGraphStore);
      } finally {
        if (prev.url) process.env.NEXMON_NEO4J_URL = prev.url;
        else deleteEnvVar("NEXMON_NEO4J_URL");
        if (prev.username) process.env.NEXMON_NEO4J_USERNAME = prev.username;
        else deleteEnvVar("NEXMON_NEO4J_USERNAME");
        if (prev.password) process.env.NEXMON_NEO4J_PASSWORD = prev.password;
        else deleteEnvVar("NEXMON_NEO4J_PASSWORD");
        if (prev.database) process.env.NEXMON_NEO4J_DATABASE = prev.database;
        else deleteEnvVar("NEXMON_NEO4J_DATABASE");
      }
    });

    it("throws a helpful error when no URL is available", () => {
      const prevUrl = process.env.NEXMON_NEO4J_URL;
      deleteEnvVar("NEXMON_NEO4J_URL");
      try {
        assert.throws(() => createGraphStore(), /NEXMON_NEO4J_URL/);
      } finally {
        if (prevUrl) process.env.NEXMON_NEO4J_URL = prevUrl;
      }
    });
  });
});
