import type {
  EmbeddingProvider,
  VectorDocument,
  VectorSearchResult,
  VectorStore,
} from "./types.js";

/**
 * Helper function to compute cosine similarity between two numeric vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Tokenizes text into a normalized word frequency map for fallback term similarity.
 */
function textToTermVector(text: string): Map<string, number> {
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
  const freq = new Map<string, number>();

  for (const word of words) {
    freq.set(word, (freq.get(word) ?? 0) + 1);
  }

  return freq;
}

/**
 * Computes cosine similarity between two text term frequency maps.
 */
function termCosineSimilarity(vecA: Map<string, number>, vecB: Map<string, number>): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const count of vecA.values()) {
    normA += count * count;
  }

  for (const count of vecB.values()) {
    normB += count * count;
  }

  if (normA === 0 || normB === 0) return 0;

  for (const [word, countA] of vecA.entries()) {
    const countB = vecB.get(word);
    if (countB) {
      dotProduct += countA * countB;
    }
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Zero-dependency in-memory Vector Store with vector cosine similarity and fallback TF term search.
 */
export class InMemoryVectorStore implements VectorStore {
  private readonly docs = new Map<string, VectorDocument>();
  private readonly embeddingProvider?: EmbeddingProvider;

  constructor(embeddingProvider?: EmbeddingProvider) {
    this.embeddingProvider = embeddingProvider;
  }

  async addDocuments(docs: VectorDocument[]): Promise<string[]> {
    const ids: string[] = [];

    // Filter documents needing embedding generation
    const needsEmbedding = docs.filter((d) => !d.embedding && this.embeddingProvider);
    if (needsEmbedding.length > 0 && this.embeddingProvider) {
      const texts = needsEmbedding.map((d) => d.text);
      const embeddings = await this.embeddingProvider.embedDocuments(texts);
      for (let i = 0; i < needsEmbedding.length; i++) {
        needsEmbedding[i].embedding = embeddings[i];
      }
    }

    for (const doc of docs) {
      const id = doc.id || crypto.randomUUID();
      const storedDoc: VectorDocument = {
        ...doc,
        id,
      };
      this.docs.set(id, storedDoc);
      ids.push(id);
    }

    return ids;
  }

  async similaritySearch(
    query: string | number[],
    k = 4,
    filter?: Record<string, unknown>,
  ): Promise<VectorSearchResult[]> {
    let queryVector: number[] | undefined;
    let queryText = "";

    if (Array.isArray(query)) {
      queryVector = query;
    } else {
      queryText = query;
      if (this.embeddingProvider) {
        queryVector = await this.embeddingProvider.embedQuery(queryText);
      }
    }

    const results: VectorSearchResult[] = [];
    const queryTermVec = queryText ? textToTermVector(queryText) : undefined;

    for (const doc of this.docs.values()) {
      // Check metadata filter if provided
      if (filter && !this.matchesFilter(doc.metadata, filter)) {
        continue;
      }

      let score = 0;

      if (queryVector && doc.embedding) {
        score = cosineSimilarity(queryVector, doc.embedding);
      } else if (queryTermVec) {
        const docTermVec = textToTermVector(doc.text);
        score = termCosineSimilarity(queryTermVec, docTermVec);
      }

      if (score > 0) {
        results.push({ document: doc, score });
      }
    }

    // Sort by similarity score descending
    results.sort((a, b) => b.score - a.score);

    return results.slice(0, k);
  }

  async deleteDocuments(ids: string[]): Promise<void> {
    for (const id of ids) {
      this.docs.delete(id);
    }
  }

  async clear(): Promise<void> {
    this.docs.clear();
  }

  private matchesFilter(
    metadata?: Record<string, unknown>,
    filter?: Record<string, unknown>,
  ): boolean {
    if (!filter) return true;
    if (!metadata) return false;

    for (const [key, val] of Object.entries(filter)) {
      if (metadata[key] !== val) {
        return false;
      }
    }
    return true;
  }
}
