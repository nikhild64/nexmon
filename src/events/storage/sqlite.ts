import type { AgentEvent, EventStore } from "../types.js";

export interface SQLiteEventStoreOptions {
  filename?: string;
}

export class SQLiteEventStore implements EventStore {
  // biome-ignore lint/suspicious/noExplicitAny: Dynamic SQLite database instance
  private db: any;
  private inMemoryFallback: Map<string, AgentEvent[]> = new Map();

  constructor(options: SQLiteEventStoreOptions = {}) {
    const dbPath = options.filename || ":memory:";
    try {
      // Try Node 22+ node:sqlite
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic import fallback
      const sqliteModule = require("node:sqlite") as any;
      if (sqliteModule?.DatabaseSync) {
        this.db = new sqliteModule.DatabaseSync(dbPath);
        this.initTable();
        return;
      }
    } catch {
      // Ignore failure, try bun:sqlite or fallback
    }

    try {
      // Try Bun bun:sqlite if running under Bun runtime
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic runtime check
      if (typeof process !== "undefined" && (process.versions as any)?.bun) {
        // biome-ignore lint/suspicious/noExplicitAny: Dynamic import fallback
        const bunSqlite = require("bun:sqlite") as any;
        if (bunSqlite?.Database) {
          this.db = new bunSqlite.Database(dbPath);
          this.initTableBun();
          return;
        }
      }
    } catch {
      // Ignore failure
    }

    // Fallback to in-memory map if native sqlite driver is unavailable
  }

  private initTable(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_events (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        step_number INTEGER,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_run_id ON agent_events(run_id);
    `);
  }

  private initTableBun(): void {
    if (!this.db) return;
    this.db.run(`
      CREATE TABLE IF NOT EXISTS agent_events (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        step_number INTEGER,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_run_id ON agent_events(run_id);
    `);
  }

  async append(event: AgentEvent): Promise<void> {
    if (this.db) {
      try {
        const payloadStr = JSON.stringify(event);
        if (typeof this.db.prepare === "function") {
          const stmt = this.db.prepare(`
            INSERT INTO agent_events (id, run_id, sequence, step_number, event_type, payload, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `);
          if (stmt.run) {
            stmt.run(
              event.id,
              event.runId,
              event.sequence,
              event.stepNumber ?? null,
              event.type,
              payloadStr,
              event.timestamp,
            );
            return;
          }
        }
      } catch {
        // Fallback to memory on db error
      }
    }

    const list = this.inMemoryFallback.get(event.runId) || [];
    list.push(event);
    this.inMemoryFallback.set(event.runId, list);
  }

  async getEvents(runId: string): Promise<AgentEvent[]> {
    if (this.db) {
      try {
        if (typeof this.db.prepare === "function") {
          const stmt = this.db.prepare(
            "SELECT payload FROM agent_events WHERE run_id = ? ORDER BY sequence ASC",
          );
          if (stmt.all) {
            // biome-ignore lint/suspicious/noExplicitAny: SQLite row type
            const rows = stmt.all(runId) as any[];
            return rows.map((r) => JSON.parse(r.payload));
          }
        }
      } catch {
        // Fallback
      }
    }

    const list = this.inMemoryFallback.get(runId);
    return list ? [...list] : [];
  }

  async getEventsUpToStep(runId: string, stepNumber: number): Promise<AgentEvent[]> {
    const events = await this.getEvents(runId);
    return events.filter((e) => e.stepNumber === undefined || e.stepNumber <= stepNumber);
  }

  async listRuns(): Promise<string[]> {
    if (this.db) {
      try {
        if (typeof this.db.prepare === "function") {
          const stmt = this.db.prepare("SELECT DISTINCT run_id FROM agent_events");
          if (stmt.all) {
            // biome-ignore lint/suspicious/noExplicitAny: SQLite row type
            const rows = stmt.all() as any[];
            return rows.map((r) => r.run_id);
          }
        }
      } catch {
        // Fallback
      }
    }
    return Array.from(this.inMemoryFallback.keys());
  }
}

export function createSQLiteEventStore(options?: SQLiteEventStoreOptions): SQLiteEventStore {
  return new SQLiteEventStore(options);
}
