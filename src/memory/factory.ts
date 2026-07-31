import { HTTPVectorStore, type HTTPVectorStoreProvider } from "./adapters/http-vector-store.js";
import { Mem0Store } from "./adapters/mem0-store.js";
import { PGVectorStore, type SQLExecutor } from "./adapters/pgvector-store.js";
import type { EmbeddingProvider, VectorStore } from "./types.js";
import { InMemoryVectorStore } from "./vector-store.js";

export type VectorStoreType =
  | "in-memory"
  | "qdrant"
  | "pinecone"
  | "chroma"
  | "pgvector"
  | "mem0"
  | "http";

export interface VectorStoreFactoryConfig {
  type?: VectorStoreType;
  url?: string;
  apiKey?: string;
  collectionName?: string;
  headers?: Record<string, string>;
  embeddingProvider?: EmbeddingProvider;
  sqlQueryExecutor?: SQLExecutor;
}

/**
 * Factory helper to instantiate vendor-agnostic Vector Stores dynamically based on configuration
 * or environment variables (NEXMON_VECTOR_STORE_TYPE, NEXMON_VECTOR_STORE_URL, NEXMON_VECTOR_STORE_KEY).
 */
export function createVectorStore(config: VectorStoreFactoryConfig = {}): VectorStore {
  const envType =
    (process.env.NEXMON_VECTOR_STORE_TYPE?.toLowerCase() as VectorStoreType) || "in-memory";
  const type = config.type || envType;

  if (type === "mem0") {
    const url = config.url || process.env.NEXMON_MEM0_URL || "https://api.mem0.ai/v1";
    const apiKey = config.apiKey || process.env.NEXMON_MEM0_API_KEY;
    return new Mem0Store({
      baseUrl: url,
      apiKey: apiKey,
      userId: process.env.NEXMON_MEM0_USER_ID,
      agentId: process.env.NEXMON_MEM0_AGENT_ID,
      embeddingProvider: config.embeddingProvider,
    });
  }

  if (type === "qdrant" || type === "pinecone" || type === "chroma" || type === "http") {
    const url = config.url || process.env.NEXMON_VECTOR_STORE_URL || "http://localhost:6333";
    const apiKey = config.apiKey || process.env.NEXMON_VECTOR_STORE_KEY;
    const collectionName =
      config.collectionName || process.env.NEXMON_VECTOR_COLLECTION || "nexmon_vectors";
    const provider: HTTPVectorStoreProvider = type === "http" ? "qdrant" : type;

    return new HTTPVectorStore({
      provider,
      url,
      apiKey,
      collectionName,
      headers: config.headers,
      embeddingProvider: config.embeddingProvider,
    });
  }

  if (type === "pgvector") {
    if (!config.sqlQueryExecutor) {
      console.warn(
        "[WARN] PGVectorStore requires a sqlQueryExecutor function. Falling back to InMemoryVectorStore.",
      );
      return new InMemoryVectorStore(config.embeddingProvider);
    }
    return new PGVectorStore({
      query: config.sqlQueryExecutor,
      tableName: config.collectionName || "nexmon_vector_documents",
      embeddingProvider: config.embeddingProvider,
    });
  }

  // Default fallback: InMemoryVectorStore
  return new InMemoryVectorStore(config.embeddingProvider);
}
