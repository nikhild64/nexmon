import { Neo4jGraphStore, type Neo4jGraphStoreOptions } from "./neo4j.js";

export interface GraphStoreConfig {
  /** Neo4j connection URL. Defaults to NEXMON_NEO4J_URL. */
  url?: string;
  /** Defaults to NEXMON_NEO4J_USERNAME (or credentials embedded in the URL). */
  username?: string;
  /** Defaults to NEXMON_NEO4J_PASSWORD (or credentials embedded in the URL). */
  password?: string;
  /** Defaults to NEXMON_NEO4J_DATABASE, then "neo4j". */
  database?: string;
  headers?: Record<string, string>;
  fetch?: typeof fetch;
}

/**
 * Factory helper to instantiate the Neo4j graph store from explicit config or
 * environment variables (NEXMON_NEO4J_URL, NEXMON_NEO4J_USERNAME,
 * NEXMON_NEO4J_PASSWORD, NEXMON_NEO4J_DATABASE) — mirroring createVectorStore.
 */
export function createGraphStore(config: GraphStoreConfig = {}): Neo4jGraphStore {
  const url = config.url || process.env.NEXMON_NEO4J_URL;
  if (!url) {
    throw new Error(
      "[Neo4j] createGraphStore requires a 'url' (or the NEXMON_NEO4J_URL environment variable), " +
        "e.g. http://localhost:7474, bolt://localhost:7687, or an AuraDB https:// endpoint.",
    );
  }

  const options: Neo4jGraphStoreOptions = {
    url,
    username: config.username || process.env.NEXMON_NEO4J_USERNAME,
    password: config.password || process.env.NEXMON_NEO4J_PASSWORD,
    database: config.database || process.env.NEXMON_NEO4J_DATABASE || "neo4j",
    headers: config.headers,
    fetch: config.fetch,
  };

  return new Neo4jGraphStore(options);
}

export const createNeo4jGraphStore = createGraphStore;
