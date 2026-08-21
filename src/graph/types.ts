/**
 * Graph Database Support - Core Types.
 *
 * Vendor-agnostic contract for graph query handlers, mirroring how SQL support
 * is decoupled through the `SQLQueryHandler` interface. Neo4j is the first
 * implementation; other graph databases can plug in by implementing the same
 * handler interface.
 */

export interface GraphQueryResult {
  /** Column names returned by the Cypher statement (empty for writes). */
  columns: string[];
  /** Row values aligned with `columns`. */
  rows: unknown[][];
}

export interface GraphSchema {
  /** Node labels currently present in the database. */
  labels: string[];
  /** Relationship types currently present in the database. */
  relationshipTypes: string[];
  /** Property keys currently present in the database. */
  propertyKeys: string[];
  /** Available database names (optional; populated when supported). */
  databases?: string[];
}

/**
 * Contract implemented by graph database adapters and consumed by graph tools.
 * `schema` / `verifyConnection` are optional so read-only or minimal handlers
 * remain trivial to implement.
 */
export interface GraphQueryHandler {
  /**
   * Executes a Cypher statement (read, write, or schema DDL such as
   * CREATE CONSTRAINT / CREATE INDEX) and returns the result rows.
   */
  query(cypher: string, params?: Record<string, unknown>): Promise<GraphQueryResult>;
  /** Returns the current graph schema (labels, relationship types, property keys). */
  schema?(): Promise<GraphSchema>;
  /** Lightweight connectivity check against the graph database. */
  verifyConnection?(): Promise<void>;
  /** Releases any held resources (no-op for stateless HTTP adapters). */
  close?(): Promise<void>;
}
