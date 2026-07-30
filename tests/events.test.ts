import assert from "node:assert";
import { test } from "node:test";
import { z } from "zod";
import {
  Agent,
  MemoryEventStore,
  RiskLevel,
  SQLiteEventStore,
  defineTool,
  reconstructStateFromEvents,
} from "../src/index.js";
import type { LLMProvider, LLMResponse } from "../src/providers/base.js";

class MockLLMProvider implements LLMProvider {
  name = "mock";
  model = "mock-model";
  private responses: LLMResponse[];
  private callCount = 0;

  constructor(responses: LLMResponse[]) {
    this.responses = responses;
  }

  async generate(): Promise<LLMResponse> {
    const res = this.responses[this.callCount];
    this.callCount++;
    if (!res) {
      return {
        message: { role: "assistant", content: "Default mock completion." },
        finish_reason: "stop",
      };
    }
    return res;
  }

  async *stream(): AsyncIterable<{ delta: { role?: "system" | "user" | "assistant" | "tool"; content?: string }; finish_reason?: string | null }> {
    const res = await this.generate();
    yield {
      delta: {
        role: res.message.role,
        content: res.message.content || undefined,
      },
      finish_reason: res.finish_reason,
    };
  }
}

test("MemoryEventStore appends and retrieves events", async () => {
  const store = new MemoryEventStore();
  const runId = "run_test_1";

  await store.append({
    id: "evt_1",
    runId,
    timestamp: Date.now(),
    sequence: 1,
    type: "run_started",
    payload: { prompt: "Hello" },
  });

  await store.append({
    id: "evt_2",
    runId,
    timestamp: Date.now(),
    sequence: 2,
    stepNumber: 1,
    type: "step_started",
    payload: {},
  });

  const events = await store.getEvents(runId);
  assert.strictEqual(events.length, 2);
  assert.strictEqual(events[0].type, "run_started");
  assert.strictEqual(events[1].type, "step_started");

  const stepEvents = await store.getEventsUpToStep(runId, 1);
  assert.strictEqual(stepEvents.length, 2);

  const runs = await store.listRuns();
  assert.deepStrictEqual(runs, [runId]);
});

test("SQLiteEventStore appends and retrieves events with fallback support", async () => {
  const store = new SQLiteEventStore();
  const runId = "run_sqlite_test";

  await store.append({
    id: "evt_sql_1",
    runId,
    timestamp: Date.now(),
    sequence: 1,
    type: "run_started",
    payload: { prompt: "Test SQLite" },
  });

  const events = await store.getEvents(runId);
  assert.strictEqual(events.length, 1);
  assert.strictEqual(events[0].type, "run_started");
});

test("Agent run with eventStore generates complete event trace", async () => {
  const calculatorTool = defineTool({
    name: "calculate",
    description: "simple calculator",
    parameters: z.object({ expression: z.string() }),
    execute: () => "42",
  });

  const provider = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_calc_1",
            type: "function",
            function: {
              name: "calculate",
              arguments: JSON.stringify({ expression: "6 * 7" }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
    {
      message: {
        role: "assistant",
        content: "The answer is 42.",
      },
      finish_reason: "stop",
    },
  ]);

  const store = new MemoryEventStore();
  const agent = new Agent({
    name: "EventTraceAgent",
    provider,
    tools: [calculatorTool],
    eventStore: store,
  });

  const result = await agent.run({ prompt: "What is 6 * 7?" });
  assert.strictEqual(result.status, "completed");
  assert.ok(result.runId);

  const events = await store.getEvents(result.runId);
  assert.ok(events.length >= 6);

  const eventTypes = events.map((e) => e.type);
  assert.ok(eventTypes.includes("run_started"));
  assert.ok(eventTypes.includes("step_started"));
  assert.ok(eventTypes.includes("llm_call_started"));
  assert.ok(eventTypes.includes("llm_call_completed"));
  assert.ok(eventTypes.includes("tool_call_requested"));
  assert.ok(eventTypes.includes("tool_call_executed"));
  assert.ok(eventTypes.includes("run_completed"));
});

test("reconstructStateFromEvents accurately rebuilds messages and state", async () => {
  const store = new MemoryEventStore();
  const runId = "run_reconstruct_test";

  const provider = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "Hello! How can I help you today?",
      },
      finish_reason: "stop",
    },
  ]);

  const agent = new Agent({
    name: "ReconstructAgent",
    provider,
    eventStore: store,
  });

  await agent.run({ runId, prompt: "Hello agent" });

  const events = await store.getEvents(runId);
  const state = reconstructStateFromEvents(events);

  assert.strictEqual(state.runId, runId);
  assert.strictEqual(state.status, "completed");
  assert.strictEqual(state.messages.length, 2);
  assert.strictEqual(state.messages[0].role, "user");
  assert.strictEqual(state.messages[0].content, "Hello agent");
  assert.strictEqual(state.messages[1].role, "assistant");
  assert.strictEqual(state.messages[1].content, "Hello! How can I help you today?");
});

test("resumeFromStore reconstructs state and continues execution after process crash simulation", async () => {
  const transferTool = defineTool({
    name: "transfer_funds",
    description: "Transfer money",
    parameters: z.object({ to: z.string(), amount: z.number() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: () => true,
    execute: ({ to, amount }) => `Transferred $${amount} to ${to}`,
  });

  const store = new MemoryEventStore();
  const runId = "run_crash_resume_1";

  const providerInitial = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_trans_1",
            type: "function",
            function: {
              name: "transfer_funds",
              arguments: JSON.stringify({ to: "Alice", amount: 100 }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
  ]);

  const agent1 = new Agent({
    name: "AgentProcess1",
    provider: providerInitial,
    tools: [transferTool],
    eventStore: store,
  });

  // Process 1 runs and pauses due to HITL requirement
  const initialResult = await agent1.run({ runId, prompt: "Transfer 100 to Alice" });
  assert.strictEqual(initialResult.status, "paused");

  // Simulate process crash: Process 2 initializes a new Agent instance sharing the eventStore
  const providerResume = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "Transfer of $100 to Alice was successfully executed.",
      },
      finish_reason: "stop",
    },
  ]);

  const agent2 = new Agent({
    name: "AgentProcess2",
    provider: providerResume,
    tools: [transferTool],
    eventStore: store,
  });

  // Resume from store with approval decision
  const resumedResult = await agent2.resumeFromStore({
    runId,
    eventStore: store,
    decision: { approved: true },
  });

  assert.strictEqual(resumedResult.status, "completed");
  assert.strictEqual(
    resumedResult.text,
    "Transfer of $100 to Alice was successfully executed.",
  );

  const finalEvents = await store.getEvents(runId);
  const resolvedEvent = finalEvents.find((e) => e.type === "approval_resolved");
  assert.ok(resolvedEvent);
});
