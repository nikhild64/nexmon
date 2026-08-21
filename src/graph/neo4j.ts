import type { GraphQueryHandler, GraphQueryResult, GraphSchema } from "./types.js";

/**
 * Neo4j Graph Database Adapter.
 *
 * Zero-hard-dependency implementation that talks to Neo4j through its
 * transactional HTTP endpoint (`POST /db/{database}/tx/commit`) using native
 * `fetch` — the same approach used by the Qdrant/Pinecone/Chroma adapters.
 * Works with Neo4j Community/Enterprise and AuraDB (HTTPS endpoint).
 *
 * Bolt URLs are normalized to their HTTP API equivalents:
 *   bolt://host:7687   -> http://host:7474
 *   bolt+s://host:7687 -> https://host:7473
 *   neo4j://host       -> http://host:7474
 */

export interface Neo4jGraphStoreOptions {
  /** Neo4j connection URL: http(s)://, bolt://, bolt+s://, neo4j:// or neo4j+s:// */
  url: string;
  username?: string;
  password?: string;
  /** Database name. Default: "neo4j" */
  database?: string;
  /** Extra headers merged into every request (e.g. AuraDB tenant headers). */
  headers?: Record<string, string>;
  /** Injectable fetch implementation (useful for tests). Default: global fetch */
  fetch?: typeof fetch;
}

export interface ParsedNeo4jConnection {
  /** HTTP(S) base URL without userinfo, ready for the tx endpoint. */
  baseUrl: string;
  username?: string;
  password?: string;
}

const KNOWN_SCHEMES = ["http", "https", "bolt", "neo4j", "bolt+s", "neo4j+s"];

/**
 * Parses a Neo4j connection URL, converting Bolt/neo4j schemes and default
 * Bolt ports (7687) to the HTTP API ports (7474 plain / 7473 TLS), and
 * extracting any embedded credentials (user:pass@host).
 */
export function parseNeo4jConnection(rawUrl: string): ParsedNeo4jConnection {
  const trimmed = rawUrl.trim();
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : "";
  const parsed =
    scheme && KNOWN_SCHEMES.includes(scheme) ? new URL(trimmed) : new URL(`http://${trimmed}`);

  const secure = scheme === "https" || scheme === "bolt+s" || scheme === "neo4j+s";
  const isBoltScheme =
    scheme === "bolt" || scheme === "neo4j" || scheme === "bolt+s" || scheme === "neo4j+s";

  let port = parsed.port;
  if (isBoltScheme && (!parsed.port || parsed.port === "7687")) {
    port = secure ? "7473" : "7474";
  }

  const username = parsed.username ? decodeURIComponent(parsed.username) : undefined;
  const password = parsed.password ? decodeURIComponent(parsed.password) : undefined;

  const pathname = parsed.pathname.replace(/\/+$/, "");
  const baseUrl = `${secure ? "https" : "http"}://${parsed.hostname}${port ? `:${port}` : ""}${pathname}`;

  return { baseUrl, username, password };
}

/** Returns the HTTP(S) base URL for a Neo4j connection string. */
export function normalizeNeo4jHttpUrl(url: string): string {
  return parseNeo4jConnection(url).baseUrl;
}

interface Neo4jTransactionResponse {
  results?: Array<{
    columns?: string[];
    data?: Array<{ row: unknown[] }>;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export class Neo4jGraphStore implements GraphQueryHandler {
  private readonly baseUrl: string;
  private readonly authHeader?: string;
  private readonly database: string;
  private readonly customHeaders: Record<string, string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: Neo4jGraphStoreOptions) {
    const conn = parseNeo4jConnection(options.url);
    this.baseUrl = conn.baseUrl;
    const username = options.username ?? conn.username;
    const password = options.password ?? conn.password;
    if (username) {
      this.authHeader = `Basic ${Buffer.from(`${username}:${password ?? ""}`).toString("base64")}`;
    }
    this.database = options.database || "neo4j";
    this.customHeaders = options.headers || {};
    this.fetchImpl = options.fetch ?? globalThis.fetch;
  }

  private getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      ...(this.authHeader ? { Authorization: this.authHeader } : {}),
      ...this.customHeaders,
    };
  }

  async query(cypher: string, params?: Record<string, unknown>): Promise<GraphQueryResult> {
    const url = `${this.baseUrl}/db/${encodeURIComponent(this.database)}/tx/commit`;
    const body = {
      statements: [
        {
          statement: cypher,
          ...(params && Object.keys(params).length > 0 ? { parameters: params } : {}),
          resultDataContents: ["row"],
        },
      ],
    };

    const response = await this.fetchImpl(url, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      if (response.status === 401 || response.status === 403) {
        const message = `[Neo4j] Authentication failed (HTTP ${response.status}) for ${this.baseUrl}. Verify NEXMON_NEO4J_USERNAME / NEXMON_NEO4J_PASSWORD. ${errText}`;
        throw new Error(message.trim());
      }
      throw new Error(`[Neo4j] Request failed (HTTP ${response.status}): ${errText}`);
    }

    const payload = (await response.json()) as Neo4jTransactionResponse;

    if (payload.errors && payload.errors.length > 0) {
      const err = payload.errors[0];
      throw new Error(`[Neo4j] ${err.code}: ${err.message}`);
    }

    const result = payload.results?.[0];
    if (!result) return { columns: [], rows: [] };

    return {
      columns: result.columns || [],
      rows: (result.data || []).map((d) => d.row),
    };
  }

  async schema(): Promise<GraphSchema> {
    const schema: GraphSchema = { labels: [], relationshipTypes: [], propertyKeys: [] };
    const queries = [
      { key: "labels", cypher: "CALL db.labels()" },
      { key: "relationshipTypes", cypher: "CALL db.relationshipTypes()" },
      { key: "propertyKeys", cypher: "CALL db.propertyKeys()" },
    ] as const;

    for (const { key, cypher } of queries) {
      try {
        const result = await this.query(cypher);
        schema[key] = result.rows.map((row) => String(row[0])).sort();
      } catch {
        // db.labels() / db.relationshipTypes() / db.propertyKeys() can be
        // unavailable on restricted deployments; degrade gracefully.
      }
    }

    return schema;
  }

  async verifyConnection(): Promise<void> {
    await this.query("RETURN 1 AS ok");
  }

  async close(): Promise<void> {
    // HTTP transactions are stateless; there is no persistent connection to release.
  }
}
