import { z } from "zod";
import type { GraphQueryHandler } from "../../graph/types.js";
import type { RiskLevel } from "../governance.js";
import { defineTool } from "../tool.js";
import type { Tool } from "../types.js";

const WRITE_PATTERN = /\b(CREATE|MERGE|SET|REMOVE|DROP|DELETE|DETACH)\b/i;

export interface GraphQueryToolOptions {
  /** Risk level for the Cypher query tool. Default: "HIGH" (it can mutate the graph). */
  riskLevel?: RiskLevel;
  /** When true, any statement containing write/schema keywords triggers HITL approval. */
  approveWrites?: boolean;
  /** Custom approval predicate over the Cypher statement. */
  requiresApproval?: (input: {
    cypher: string;
    params?: Record<string, unknown>;
  }) => boolean | Promise<boolean>;
}

function formatRows(columns: string[], rows: unknown[][]): string {
  if (rows.length === 0) return "[]";
  if (columns.length === 0) return JSON.stringify(rows, null, 2);
  const objects = rows.map((row) => {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < columns.length; i++) {
      obj[columns[i]] = row[i];
    }
    return obj;
  });
  return JSON.stringify(objects, null, 2);
}

/**
 * Creates a standard Cypher Query Tool bound to a graph database handler.
 * The LLM uses this to both read the graph and drive graph creation
 * (CREATE CONSTRAINT / CREATE INDEX, nodes, and relationships) via chat.
 */
export function createCypherQueryTool(
  handler?: GraphQueryHandler,
  options: GraphQueryToolOptions = {},
) {
  return defineTool({
    name: "cypher_query",
    description:
      "Executes a Cypher statement against the configured Neo4j graph database and returns the result rows as JSON. " +
      "Supports reads (MATCH/RETURN) as well as writes and schema DDL (CREATE, MERGE, SET, CREATE CONSTRAINT, " +
      "CREATE INDEX) so you can design and build the graph directly. Call graph_schema first to inspect existing " +
      "labels, relationship types, and property keys before creating anything. Prefer parameterized queries via the " +
      "params field. Returns [] for statements without a RETURN.",
    parameters: z.object({
      cypher: z
        .string()
        .describe(
          "Cypher statement to execute (e.g. CREATE CONSTRAINT ... FOR (n:Person) REQUIRE n.name IS UNIQUE)",
        ),
      params: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Optional parameters referenced by $name in the Cypher statement"),
    }),
    riskLevel: options.riskLevel ?? "HIGH",
    requiresApproval:
      options.requiresApproval ??
      (options.approveWrites ? (input) => WRITE_PATTERN.test(input.cypher) : undefined),
    execute: async ({ cypher, params }) => {
      if (!handler) {
        return "Graph Error: No GraphQueryHandler connection configured. Provide a handler to createCypherQueryTool().";
      }
      try {
        const result = await handler.query(cypher, params);
        return formatRows(result.columns, result.rows);
      } catch (err) {
        return `Cypher Query Error: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}

/**
 * Creates a Graph Schema Inspection Tool bound to a graph database handler.
 * Returns the current labels, relationship types, and property keys so the
 * agent can check existing state before creating constraints or data.
 */
export function createGraphSchemaTool(handler?: GraphQueryHandler) {
  return defineTool({
    name: "graph_schema",
    description:
      "Inspects the configured Neo4j graph database and returns its current schema: node labels, relationship " +
      "types, property keys, and available databases. Call this before creating nodes, relationships, constraints, " +
      "or indexes to understand existing structure and avoid duplicate constraints.",
    riskLevel: "LOW",
    parameters: z.object({}),
    execute: async () => {
      if (!handler) {
        return "Graph Error: No GraphQueryHandler connection configured. Provide a handler to createGraphSchemaTool().";
      }
      if (!handler.schema) {
        return "Graph Notice: The configured handler does not support schema introspection.";
      }
      try {
        const schema = await handler.schema();
        const lines = [
          `Labels: ${schema.labels.length > 0 ? schema.labels.join(", ") : "(none)"}`,
          `Relationship Types: ${schema.relationshipTypes.length > 0 ? schema.relationshipTypes.join(", ") : "(none)"}`,
          `Property Keys: ${schema.propertyKeys.length > 0 ? schema.propertyKeys.join(", ") : "(none)"}`,
        ];
        if (schema.databases && schema.databases.length > 0) {
          lines.push(`Databases: ${schema.databases.join(", ")}`);
        }
        return lines.join("\n");
      } catch (err) {
        return `Graph Schema Error: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}

/**
 * Convenience factory returning both graph tools ([cypher_query, graph_schema])
 * for one-line agent wiring:
 *   const agent = createAgent({ tools: createGraphTools(createGraphStore({ url })) });
 */
export function createGraphTools(
  handler?: GraphQueryHandler,
  options: GraphQueryToolOptions = {},
): [Tool, Tool] {
  return [createCypherQueryTool(handler, options), createGraphSchemaTool(handler)];
}

/** Standalone Cypher query tool (returns a friendly error until a handler is provided). */
export const cypherQueryTool = createCypherQueryTool();

/** Standalone graph schema inspection tool (returns a friendly error until a handler is provided). */
export const graphSchemaTool = createGraphSchemaTool();
