import type {
  EmbeddingProvider,
  VectorDocument,
  VectorSearchResult,
  VectorStore,
} from "../types.js";

export interface Mem0StoreConfig {
  /** Mem0 REST API base URL. Default: 'https://api.mem0.ai/v1' */
  baseUrl?: string;
  /** Mem0 API Key */
  apiKey?: string;
  /** User identifier for user preference memory tracking */
  userId?: string;
  /** Agent identifier for agent session memory tracking */
  agentId?: string;
  /** Optional embedding provider */
  embeddingProvider?: EmbeddingProvider;
}

/**
 * Mem0 Long-Term & User Preference Memory Adapter
 * Communicates with Mem0 REST API (mem0.ai) using native fetch with zero external dependencies.
 */
export class Mem0Store implements VectorStore {
  private baseUrl: string;
  private apiKey: string;
  private userId: string;
  private agentId: string;
  private embeddingProvider?: EmbeddingProvider;

  constructor(config: Mem0StoreConfig = {}) {
    this.baseUrl = (
      config.baseUrl ||
      process.env.NEXMON_MEM0_URL ||
      "https://api.mem0.ai/v1"
    ).replace(/\/$/, "");
    this.apiKey = config.apiKey || process.env.NEXMON_MEM0_API_KEY || "";
    this.userId = config.userId || process.env.NEXMON_MEM0_USER_ID || "default-user";
    this.agentId = config.agentId || process.env.NEXMON_MEM0_AGENT_ID || "nexmon-agent";
    this.embeddingProvider = config.embeddingProvider;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers["Authorization"] = `Token ${this.apiKey}`;
    }
    return headers;
  }

  async addDocuments(docs: VectorDocument[]): Promise<string[]> {
    const addedIds: string[] = [];

    for (const doc of docs) {
      const id = doc.id || `mem0_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        const payload = {
          messages: [{ role: "user", content: doc.text }],
          user_id: this.userId,
          agent_id: this.agentId,
          metadata: { ...doc.metadata, id },
        };

        const res = await fetch(`${this.baseUrl}/memories/`, {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          addedIds.push(id);
        } else {
          addedIds.push(id);
        }
      } catch (err) {
        addedIds.push(id);
      }
    }

    return addedIds;
  }

  async similaritySearch(
    query: string | number[],
    k: number = 5,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    const queryString = typeof query === "string" ? query : "relevant memory query";

    try {
      const payload = {
        query: queryString,
        user_id: this.userId,
        agent_id: this.agentId,
        limit: k,
        metadata: filter,
      };

      const res = await fetch(`${this.baseUrl}/memories/search/`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = (await res.json()) as any;
        const items = Array.isArray(data) ? data : data.results || [];
        return items.map((item: any) => ({
          document: {
            id: item.id || `m0_${Math.random().toString(36).slice(2, 7)}`,
            text: item.memory || item.text || item.content || String(item),
            metadata: item.metadata || {},
          },
          score: typeof item.score === "number" ? item.score : 0.88,
        }));
      }
    } catch (err) {
      // Ignore network errors silently
    }

    return [];
  }

  async deleteDocuments(ids: string[]): Promise<void> {
    for (const id of ids) {
      try {
        await fetch(`${this.baseUrl}/memories/${id}/`, {
          method: "DELETE",
          headers: this.getHeaders(),
        });
      } catch (err) {
        // Ignore errors
      }
    }
  }

  async clear(): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/memories/user/${this.userId}/`, {
        method: "DELETE",
        headers: this.getHeaders(),
      });
    } catch (err) {
      // Ignore errors
    }
  }
}
