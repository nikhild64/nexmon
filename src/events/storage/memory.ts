import type { AgentEvent, EventStore } from "../types.js";

export class MemoryEventStore implements EventStore {
  private eventsByRun: Map<string, AgentEvent[]> = new Map();

  async append(event: AgentEvent): Promise<void> {
    const list = this.eventsByRun.get(event.runId) || [];
    list.push(event);
    this.eventsByRun.set(event.runId, list);
  }

  async getEvents(runId: string): Promise<AgentEvent[]> {
    const list = this.eventsByRun.get(runId);
    return list ? [...list] : [];
  }

  async getEventsUpToStep(runId: string, stepNumber: number): Promise<AgentEvent[]> {
    const list = await this.getEvents(runId);
    return list.filter((e) => e.stepNumber === undefined || e.stepNumber <= stepNumber);
  }

  async listRuns(): Promise<string[]> {
    return Array.from(this.eventsByRun.keys());
  }

  clear(): void {
    this.eventsByRun.clear();
  }
}

export function createMemoryEventStore(): MemoryEventStore {
  return new MemoryEventStore();
}
