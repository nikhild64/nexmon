import type {
  EmbeddingProvider,
  VectorDocument,
  VectorSearchResult,
  VectorStore,
} from "../types.js";

export type SQLExecutor = (sql: string, params: unknown[]) => Promise<unknown[]>;

export interface PGVectorStoreOptions {
  query: SQLExecutor;
  tableName?: string;
  embeddingProvider?: EmbeddingProvider;
}

/**
 * PostgreSQL pgvector Adapter.
 * Decoupled from specific DB drivers; accepts a generic SQL query executor function
 * (e.g. pg Pool.query, postgres.js, Drizzle, or Prisma).
 */
export class PGVectorStore implements VectorStore {
  private readonly queryExecutor: SQLExecutor;
  private readonly tableName: string;
  private readonly embeddingProvider?: EmbeddingProvider;

  constructor(options: PGVectorStoreOptions) {
    this.queryExecutor = options.query;
    this.tableName = options.tableName || "nexmon_vector_documents";
    this.embeddingProvider = options.embeddingProvider;
  }

  async addDocuments(docs: VectorDocument[]): Promise<string[]> {
    if (docs.length === 0) return [];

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

      const vectorStr = doc.embedding ? `[${doc.embedding.join(",")}]` : "[]";
      const metadataStr = JSON.stringify(doc.metadata || {});

      const sql = `
        INSERT INTO ${this.tableName} (id, text, metadata, embedding)
        VALUES ($1, $2, $3, $4::vector)
        ON CONFLICT (id) DO UPDATE
        SET text = EXCLUDED.text, metadata = EXCLUDED.metadata, embedding = EXCLUDED.embedding
      `;

      await this.queryExecutor(sql, [id, doc.text, metadataStr, vectorStr]);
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
        `PGVectorStore requires either a pre-computed vector array or an embeddingProvider to process query string "${query}".`,
      );
    }

    const vectorStr = `[${queryVector.join(",")}]`;
    let filterSql = "";
    const params: unknown[] = [vectorStr, k];

    if (filter) {
      filterSql = "WHERE metadata @> $3::jsonb";
      params.push(JSON.stringify(filter));
    }

    const sql = `
      SELECT id, text, metadata, 1 - (embedding <=> $1::vector) AS score
      FROM ${this.tableName}
      ${filterSql}
      ORDER BY embedding <=> $1::vector ASC
      LIMIT $2
    `;

    const rows = (await this.queryExecutor(sql, params)) as Array<{
      id: string;
      text: string;
      metadata: Record<string, unknown> | string;
      score: number;
    }>;

    return (rows || []).map((row) => {
      const metadata =
        typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata;
      return {
        document: {
          id: row.id,
          text: row.text,
          metadata,
        },
        score: Number(row.score),
      };
    });
  }

  async deleteDocuments(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const sql = `DELETE FROM ${this.tableName} WHERE id = ANY($1::text[])`;
    await this.queryExecutor(sql, [ids]);
  }

  async clear(): Promise<void> {
    const sql = `TRUNCATE TABLE ${this.tableName}`;
    await this.queryExecutor(sql, []);
  }
}
