import type { LLMMessage } from "../providers/base.js";

// ==========================================
// Token Estimator Types
// ==========================================

export interface TokenEstimator {
  estimateTokens(text: string): number;
  estimateMessagesTokens(messages: LLMMessage[]): number;
}

// ==========================================
// Working Memory Types
// ==========================================

export type CompactionStrategy = "sliding_window" | "truncate_tool_results" | "summarize_oldest";

export interface WorkingMemoryConfig {
  /** Maximum token budget for messages. Default: 4096 */
  maxContextTokens?: number;
  /** Compaction strategy when limit is reached. Default: 'sliding_window' */
  compactionStrategy?: CompactionStrategy;
  /** Max characters allowed per tool result before snippetting. Default: 2000 */
  maxToolResultLength?: number;
  /** Custom token estimator implementation */
  tokenEstimator?: TokenEstimator;
  /** System instruction preservation guarantee. Default: true */
  preserveSystemPrompt?: boolean;
}

export interface PrepareMessagesOptions {
  messages: LLMMessage[];
  instructions?: string;
  maxTokens?: number;
}

// ==========================================
// Short-Term Memory (KV Session Store) Types
// ==========================================

export interface ShortTermEntry<T = unknown> {
  key: string;
  value: T;
  createdAt: number;
  expiresAt?: number;
}

export interface ShortTermMemoryStore {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
}

// ==========================================
// Vector Store (Episodic Memory) Types
// ==========================================

export interface VectorDocument {
  id: string;
  text: string;
  metadata?: Record<string, unknown>;
  embedding?: number[];
}

export interface VectorSearchResult {
  document: VectorDocument;
  score: number;
}

export interface EmbeddingProvider {
  embedQuery(text: string): Promise<number[]>;
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export interface VectorStore {
  addDocuments(docs: VectorDocument[]): Promise<string[]>;
  similaritySearch(
    query: string | number[],
    k?: number,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]>;
  deleteDocuments(ids: string[]): Promise<void>;
  clear(): Promise<void>;
}
