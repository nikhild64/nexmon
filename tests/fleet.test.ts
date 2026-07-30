import { describe, expect, test } from "bun:test";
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
  test("delegates execution to child subagent with isolated context window", async () => {
    const childAgent = createAgent({
      name: "ChildWorker",
      instructions: "Assist with sub-tasks.",
      provider: mockProvider,
    });

    const result = await SubagentDelegationBridge.delegate({
      agent: childAgent,
      input: "Calculate 2 + 2",
    });

    expect(result.status).toBe("completed");
    expect(result.subagentName).toBe("ChildWorker");
    expect(result.output).toBe("Subagent answer");
    expect(result.depth).toBe(1);
  });

  test("enforces delegation depth guard limit", async () => {
    const childAgent = createAgent({
      name: "RecursiveChild",
      instructions: "Recurse",
      provider: mockProvider,
    });

    expect(
      SubagentDelegationBridge.delegate({
        agent: childAgent,
        input: "Run recursive task",
        depth: 4,
        maxDelegationDepth: 3,
      }),
    ).rejects.toThrow("Max subagent delegation depth exceeded");
  });

  test("creates dynamic delegation tool callable by parent agents", async () => {
    const childAgent = createAgent({
      name: "SpecializedSubagent",
      instructions: "Process data",
      provider: mockProvider,
    });

    const tool = createDelegationTool(childAgent, {
      name: "delegate_task",
    });

    expect(tool.name).toBe("delegate_task");

    const toolOutput = await tool.execute({ task: "Process payload" });
    expect(toolOutput).toBe("Subagent answer");
  });

  test("runs subagents in parallel via AgentFleet.runParallel", async () => {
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

    expect(fleetResult.results.length).toBe(2);
    expect(fleetResult.hasErrors).toBe(false);
    expect(fleetResult.results[0].result.status).toBe("completed");
    expect(fleetResult.results[1].result.status).toBe("completed");
  });

  test("Agent.prototype.delegate method helper works correctly", async () => {
    const parent = createAgent({
      name: "Parent",
      provider: mockProvider,
    });
    const child = createAgent({
      name: "Child",
      provider: mockProvider,
    });

    const res = await parent.delegate(child, "Do work");
    expect(res.status).toBe("completed");
    expect(res.subagentName).toBe("Child");
  });
});
