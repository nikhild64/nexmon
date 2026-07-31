import type {
  EmbeddingProvider,
  VectorDocument,
  VectorSearchResult,
  VectorStore,
} from "../types.js";

export type HTTPVectorStoreProvider = "qdrant" | "pinecone" | "chroma" | "custom";

export interface HTTPVectorStoreOptions {
  provider: HTTPVectorStoreProvider;
  url: string;
  apiKey?: string;
  collectionName?: string;
  headers?: Record<string, string>;
  embeddingProvider?: EmbeddingProvider;
}

/**
 * Universal REST-based Vector Store Adapter.
 * Communicates with Qdrant, Pinecone, ChromaDB, or custom REST vector endpoints
 * using standard native fetch with ZERO external npm dependencies.
 */
export class HTTPVectorStore implements VectorStore {
  private readonly provider: HTTPVectorStoreProvider;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly collectionName: string;
  private readonly customHeaders: Record<string, string>;
  private readonly embeddingProvider?: EmbeddingProvider;

  constructor(options: HTTPVectorStoreOptions) {
    this.provider = options.provider;
    this.baseUrl = options.url.replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.collectionName = options.collectionName || "nexmon_vectors";
    this.customHeaders = options.headers || {};
    this.embeddingProvider = options.embeddingProvider;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...this.customHeaders,
    };

    if (this.apiKey) {
      if (this.provider === "qdrant") {
        headers["api-key"] = this.apiKey;
      } else if (this.provider === "pinecone") {
        headers["Api-Key"] = this.apiKey;
      } else {
        headers["Authorization"] = `Bearer ${this.apiKey}`;
      }
    }

    return headers;
  }

  async addDocuments(docs: VectorDocument[]): Promise<string[]> {
    if (docs.length === 0) return [];

    // Auto-generate embeddings if missing and embeddingProvider is set
    const needsEmbeddings = docs.filter((d) => !d.embedding && this.embeddingProvider);
    if (needsEmbeddings.length > 0 && this.embeddingProvider) {
      const texts = needsEmbeddings.map((d) => d.text);
      const embeddings = await this.embeddingProvider.embedDocuments(texts);
      for (let i = 0; i < needsEmbeddings.length; i++) {
        needsEmbeddings[i].embedding = embeddings[i];
      }
    }

    const ids: string[] = [];

    for (const doc of docs) {
      const id = doc.id || crypto.randomUUID();
      doc.id = id;
      ids.push(id);
    }

    if (this.provider === "qdrant") {
      await this.upsertQdrant(docs);
    } else if (this.provider === "pinecone") {
      await this.upsertPinecone(docs);
    } else if (this.provider === "chroma") {
      await this.upsertChroma(docs);
    } else {
      await this.upsertCustom(docs);
    }

    return ids;
  }

  async similaritySearch(
    query: string | number[],
    k = 4,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    let queryVector: number[] | undefined;

    if (Array.isArray(query)) {
      queryVector = query;
    } else if (this.embeddingProvider) {
      queryVector = await this.embeddingProvider.embedQuery(query);
    } else {
      throw new Error(
        `HTTPVectorStore requires either a pre-computed vector array or an embeddingProvider to process query string "${query}".`,
      );
    }

    if (this.provider === "qdrant") {
      return this.searchQdrant(queryVector, k, filter);
    }
    if (this.provider === "pinecone") {
      return this.searchPinecone(queryVector, k, filter);
    }
    if (this.provider === "chroma") {
      return this.searchChroma(queryVector, k, filter);
    }
    return this.searchCustom(queryVector, k, filter);
  }

  async deleteDocuments(ids: string[]): Promise<void> {
    if (ids.length === 0) return;

    if (this.provider === "qdrant") {
      await fetch(`${this.baseUrl}/collections/${this.collectionName}/points/delete`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ points: ids }),
      });
    } else if (this.provider === "pinecone") {
      await fetch(`${this.baseUrl}/vectors/delete`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ ids }),
      });
    }
  }

  async clear(): Promise<void> {
    if (this.provider === "qdrant") {
      await fetch(`${this.baseUrl}/collections/${this.collectionName}`, {
        method: "DELETE",
        headers: this.getHeaders(),
      });
    }
  }

  // Provider-specific implementation details
  private async upsertQdrant(docs: VectorDocument[]): Promise<void> {
    const points = docs.map((d) => ({
      id: d.id,
      vector: d.embedding || [],
      payload: {
        text: d.text,
        metadata: d.metadata || {},
      },
    }));

    const response = await fetch(
      `${this.baseUrl}/collections/${this.collectionName}/points?wait=true`,
      {
        method: "PUT",
        headers: this.getHeaders(),
        body: JSON.stringify({ points }),
      },
    );

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Qdrant upsert failed (${response.status}): ${errText}`);
    }
  }

  private async searchQdrant(
    queryVector: number[],
    k: number,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    const payload: Record<string, unknown> = {
      vector: queryVector,
      limit: k,
      with_payload: true,
    };

    if (filter) {
      payload.filter = filter;
    }

    const response = await fetch(
      `${this.baseUrl}/collections/${this.collectionName}/points/search`,
      {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Qdrant search failed (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as {
      result: Array<{
        id: string;
        score: number;
        payload?: { text?: string; metadata?: Record<string, unknown> };
      }>;
    };

    return (data.result || []).map((item) => ({
      document: {
        id: String(item.id),
        text: item.payload?.text || "",
        metadata: item.payload?.metadata,
      },
      score: item.score,
    }));
  }

  private async upsertPinecone(docs: VectorDocument[]): Promise<void> {
    const vectors = docs.map((d) => ({
      id: d.id,
      values: d.embedding || [],
      metadata: {
        text: d.text,
        ...(d.metadata || {}),
      },
    }));

    const response = await fetch(`${this.baseUrl}/vectors/upsert`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ vectors }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Pinecone upsert failed (${response.status}): ${errText}`);
    }
  }

  private async searchPinecone(
    queryVector: number[],
    k: number,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    const response = await fetch(`${this.baseUrl}/query`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({
        vector: queryVector,
        topK: k,
        includeMetadata: true,
        filter,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Pinecone search failed (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as {
      matches: Array<{ id: string; score: number; metadata?: Record<string, unknown> }>;
    };

    return (data.matches || []).map((item) => {
      const { text, ...restMeta } = item.metadata || {};
      return {
        document: {
          id: item.id,
          text: (text as string) || "",
          metadata: restMeta,
        },
        score: item.score,
      };
    });
  }

  private async upsertChroma(docs: VectorDocument[]): Promise<void> {
    const ids = docs.map((d) => d.id!);
    const embeddings = docs.map((d) => d.embedding || []);
    const documents = docs.map((d) => d.text);
    const metadatas = docs.map((d) => d.metadata || {});

    const response = await fetch(`${this.baseUrl}/api/v1/collections/${this.collectionName}/add`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ ids, embeddings, documents, metadatas }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`ChromaDB add failed (${response.status}): ${errText}`);
    }
  }

  private async searchChroma(
    queryVector: number[],
    k: number,
    _filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    const response = await fetch(
      `${this.baseUrl}/api/v1/collections/${this.collectionName}/query`,
      {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({
          query_embeddings: [queryVector],
          n_results: k,
        }),
      },
    );

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`ChromaDB query failed (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as {
      ids?: string[][];
      distances?: number[][];
      documents?: string[][];
      metadatas?: Record<string, unknown>[][];
    };

    const results: VectorSearchResult[] = [];
    if (data.ids?.[0]) {
      for (let i = 0; i < data.ids[0].length; i++) {
        const id = data.ids[0][i];
        const dist = data.distances?.[0]?.[i] ?? 0;
        const text = data.documents?.[0]?.[i] ?? "";
        const metadata = data.metadatas?.[0]?.[i];
        // Chroma distances: smaller is better, convert to similarity score
        const score = 1 / (1 + dist);

        results.push({
          document: { id, text, metadata },
          score,
        });
      }
    }

    return results;
  }

  private async upsertCustom(docs: VectorDocument[]): Promise<void> {
    const response = await fetch(`${this.baseUrl}/vectors`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ documents: docs, collection: this.collectionName }),
    });

    if (!response.ok) {
      throw new Error(`Custom REST vector store upsert failed with status ${response.status}`);
    }
  }

  private async searchCustom(
    queryVector: number[],
    k: number,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    const response = await fetch(`${this.baseUrl}/vectors/search`, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ vector: queryVector, k, filter, collection: this.collectionName }),
    });

    if (!response.ok) {
      throw new Error(`Custom REST vector store search failed with status ${response.status}`);
    }

    const data = (await response.json()) as { results: VectorSearchResult[] };
    return data.results || [];
  }
}
