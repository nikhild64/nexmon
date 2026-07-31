import { z } from "zod";
import { defineTool } from "../tool.js";

export interface SQLQueryHandler {
  query(sql: string, params?: unknown[]): Promise<unknown[]>;
}

/**
 * Creates a standard SQL Query Tool bound to a database connection handler.
 */
export function createSqlQueryTool(handler?: SQLQueryHandler) {
  return defineTool({
    name: "sql_query",
    description:
      "Executes SQL query commands against configured database instance and returns row results.",
    parameters: z.object({
      sql: z.string().describe("SQL query command (e.g. SELECT * FROM users LIMIT 10)"),
      params: z.array(z.unknown()).optional().describe("Optional parameterized query values"),
    }),
    execute: async ({ sql, params }) => {
      if (!handler) {
        return "SQL Error: No SQLQueryHandler database connection configured.";
      }
      try {
        const rows = await handler.query(sql, params);
        return JSON.stringify(rows, null, 2);
      } catch (err) {
        return `SQL Query Error: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}

export const sqlQueryTool = createSqlQueryTool();
