import type { ShortTermEntry, ShortTermMemoryStore } from "./types.js";

/**
 * In-memory implementation of ShortTermMemoryStore with TTL expiration handling.
 */
export class MemoryShortTermStore implements ShortTermMemoryStore {
  private readonly store = new Map<string, ShortTermEntry>();

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value as T;
  }

  async set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void> {
    const now = Date.now();
    const entry: ShortTermEntry = {
      key,
      value,
      createdAt: now,
      expiresAt: ttlMs ? now + ttlMs : undefined,
    };
    this.store.set(key, entry);
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  async keys(): Promise<string[]> {
    const now = Date.now();
    const activeKeys: string[] = [];

    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt && now > entry.expiresAt) {
        this.store.delete(key);
      } else {
        activeKeys.push(key);
      }
    }

    return activeKeys;
  }
}

/**
 * ShortTermMemory provides key-value session storage, TTL expiration, and namespace isolation for agent state.
 */
export class ShortTermMemory {
  readonly store: ShortTermMemoryStore;
  readonly namespace?: string;

  constructor(store: ShortTermMemoryStore = new MemoryShortTermStore(), namespace?: string) {
    this.store = store;
    this.namespace = namespace;
  }

  private resolveKey(key: string): string {
    return this.namespace ? `${this.namespace}:${key}` : key;
  }

  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.store.get<T>(this.resolveKey(key));
  }

  async set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void> {
    return this.store.set<T>(this.resolveKey(key), value, ttlMs);
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(this.resolveKey(key));
  }

  async clear(): Promise<void> {
    if (!this.namespace) {
      return this.store.clear();
    }

    const prefix = `${this.namespace}:`;
    const allKeys = await this.store.keys();
    for (const k of allKeys) {
      if (k.startsWith(prefix)) {
        await this.store.delete(k);
      }
    }
  }

  async keys(): Promise<string[]> {
    const allKeys = await this.store.keys();
    if (!this.namespace) {
      return allKeys;
    }

    const prefix = `${this.namespace}:`;
    return allKeys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }

  /**
   * Returns a scoped ShortTermMemory instance for a specific namespace.
   */
  forNamespace(namespace: string): ShortTermMemory {
    const combinedNs = this.namespace ? `${this.namespace}:${namespace}` : namespace;
    return new ShortTermMemory(this.store, combinedNs);
  }
}
