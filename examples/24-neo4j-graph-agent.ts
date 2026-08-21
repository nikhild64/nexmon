import { createAgent, createGraphStore, createGraphTools } from "../src/index.js";

/**
 * Nexmon Example 24: Neo4j Graph Database Agent (Chat-Driven Graph Creation).
 *
 * Demonstrates the Graph Database Support plugin:
 *   - Connect to Neo4j via a URL (http/https/bolt/neo4j schemes, zero dependencies)
 *   - Attach `cypher_query` + `graph_schema` tools to an agent
 *   - The agent designs and CREATES the graph schema, constraints, and data
 *     directly from natural-language chat requests
 *
 * Prerequisites: a running Neo4j instance (local Docker, self-hosted, or AuraDB).
 *
 *   docker run --name neo4j -p 7474:7474 -p 7687:7687 \
 *     -e NEO4J_AUTH=neo4j/password neo4j:5
 *
 * Set credentials via env vars or the config below, then run:
 *   npx tsx examples/24-neo4j-graph-agent.ts
 */

async function main() {
  const url = process.env.NEXMON_NEO4J_URL || "http://localhost:7474";
  const username = process.env.NEXMON_NEO4J_USERNAME || "neo4j";
  const password = process.env.NEXMON_NEO4J_PASSWORD || "password";
  const database = process.env.NEXMON_NEO4J_DATABASE || "neo4j";

  console.log("=== Nexmon Example 24: Neo4j Graph Database Agent ===\n");
  console.log(`Connecting to Neo4j at ${url} (database: ${database})...`);

  // 1. Create the graph store (URL-driven, zero-dependency HTTP adapter).
  const store = createGraphStore({ url, username, password, database });

  // 2. Verify connectivity early so failures are easy to diagnose.
  try {
    await store.verifyConnection();
    console.log("  [OK] Connected to Neo4j.\n");
  } catch (err) {
    console.warn(
      `\n[WARN] Could not reach Neo4j at ${url}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    console.warn(
      "Start Neo4j locally with:\n" +
        "  docker run --name neo4j -p 7474:7474 -p 7687:7687 -e NEO4J_AUTH=neo4j/password neo4j:5",
    );
    return;
  }

  // 3. Build the graph tools: [cypher_query, graph_schema].
  const [cypherQueryTool, graphSchemaTool] = createGraphTools(store);

  // 4. Create the agent. The instructions tell it it can design and build the
  //    graph itself via chat.
  const agent = createAgent({
    name: "Neo4jGraphAgent",
    model: "gpt-4o-mini",
    instructions:
      "You are a Neo4j graph database engineer. Use graph_schema to inspect the current graph, then use " +
      "cypher_query to design and build the graph: create constraints and indexes, then create nodes and " +
      "relationships. Prefer parameterized Cypher. Never run destructive statements (DROP/DELETE) unless the " +
      "user explicitly asks. Answer questions about the graph using MATCH queries.",
    tools: [cypherQueryTool, graphSchemaTool],
  });

  // 5. Chat-driven graph creation: the agent builds the graph from a prompt.
  console.log("--> 1. Inspecting existing graph schema...");
  const schemaResult = await agent.chat(
    "Check the current graph schema so you know what already exists.",
  );
  console.log(`    Agent: ${schemaResult.text}\n`);

  console.log("--> 2. Chat-driven graph creation (constraints, nodes, relationships)...");
  const createResult = await agent.chat(
    "Create a knowledge graph of books: a Person can WRITE a Book, and a Publisher PUBLISHES a Book. " +
      "Add uniqueness constraints on Person.name, Book.title, and Publisher.name (only if they do not already " +
      "exist), then seed it with 2 authors, 2 books, and 1 publisher and connect them. Report what you created.",
  );
  console.log(`    Agent: ${createResult.text}\n`);

  console.log("--> 3. Querying the created graph via chat...");
  const queryResult = await agent.chat(
    "Who wrote the books in the graph? Show titles and authors.",
  );
  console.log(`    Agent: ${queryResult.text}\n`);

  console.log("=== Neo4j Graph Agent Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
