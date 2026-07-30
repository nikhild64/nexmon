import assert from "node:assert";
import { describe, it } from "node:test";
import {
  AgentFleet,
  SubagentDelegationBridge,
  createAgent,
  createDelegationTool,
} from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

const mockProvider: LLMProvider = {
  name: "MockProvider",
  model: "mock-model",
  async generate() {
    return {
      message: { role: "assistant", content: "Subagent answer" },
      finish_reason: "stop",
    };
  },
  async *stream() {
    yield { delta: { content: "Subagent answer" }, finish_reason: "stop" };
  },
};

describe("Subagent Fleet & Parent-Child Delegation", () => {
  it("delegates execution to child subagent with isolated context window", async () => {
    const childAgent = createAgent({
      name: "ChildWorker",
      instructions: "Assist with sub-tasks.",
      provider: mockProvider,
    });

    const result = await SubagentDelegationBridge.delegate({
      agent: childAgent,
      input: "Calculate 2 + 2",
    });

    assert.strictEqual(result.status, "completed");
    assert.strictEqual(result.subagentName, "ChildWorker");
    assert.strictEqual(result.output, "Subagent answer");
    assert.strictEqual(result.depth, 1);
  });

  it("enforces delegation depth guard limit", async () => {
    const childAgent = createAgent({
      name: "RecursiveChild",
      instructions: "Recurse",
      provider: mockProvider,
    });

    await assert.rejects(
      async () => {
        await SubagentDelegationBridge.delegate({
          agent: childAgent,
          input: "Run recursive task",
          depth: 4,
          maxDelegationDepth: 3,
        });
      },
      {
        message: /Max subagent delegation depth exceeded/,
      },
    );
  });

  it("creates dynamic delegation tool callable by parent agents", async () => {
    const childAgent = createAgent({
      name: "SpecializedSubagent",
      instructions: "Process data",
      provider: mockProvider,
    });

    const tool = createDelegationTool(childAgent, {
      name: "delegate_task",
    });

    assert.strictEqual(tool.name, "delegate_task");

    const toolOutput = await tool.execute({ task: "Process payload" });
    assert.strictEqual(toolOutput, "Subagent answer");
  });

  it("runs subagents in parallel via AgentFleet.runParallel", async () => {
    const sub1 = createAgent({
      name: "Sub1",
      provider: mockProvider,
    });
    const sub2 = createAgent({
      name: "Sub2",
      provider: mockProvider,
    });

    const fleetResult = await AgentFleet.runParallel([
      { agent: sub1, input: "Task 1" },
      { agent: sub2, input: "Task 2" },
    ]);

    assert.strictEqual(fleetResult.results.length, 2);
    assert.strictEqual(fleetResult.hasErrors, false);
    assert.strictEqual(fleetResult.results[0].result.status, "completed");
    assert.strictEqual(fleetResult.results[1].result.status, "completed");
  });

  it("Agent.prototype.delegate method helper works correctly", async () => {
    const parent = createAgent({
      name: "Parent",
      provider: mockProvider,
    });
    const child = createAgent({
      name: "Child",
      provider: mockProvider,
    });

    const res = await parent.delegate(child, "Do work");
    assert.strictEqual(res.status, "completed");
    assert.strictEqual(res.subagentName, "Child");
  });
});
