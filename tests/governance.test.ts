import assert from "node:assert";
import { test } from "node:test";
import { z } from "zod";
import { Agent, RiskLevel, defineTool, evaluateToolGovernance } from "../src/index.js";
import type { LLMProvider, LLMResponse } from "../src/providers/base.js";

// Mock LLM provider for deterministic governance testing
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
        message: { role: "assistant", content: "Done." },
        finish_reason: "stop",
      };
    }
    return res;
  }

  async *stream(): AsyncIterable<{
    delta: { role?: "system" | "user" | "assistant" | "tool"; content?: string };
    finish_reason?: string | null;
  }> {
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

test("evaluateToolGovernance defaults to LOW risk and no approval required", async () => {
  const sampleTool = defineTool({
    name: "sample",
    description: "sample tool",
    parameters: z.object({ value: z.string() }),
    execute: () => "ok",
  });

  const evaluation = await evaluateToolGovernance(sampleTool, { value: "test" });
  assert.strictEqual(evaluation.riskLevel, RiskLevel.LOW);
  assert.strictEqual(evaluation.requiresApproval, false);
  assert.strictEqual(evaluation.isBlocked, false);
});

test("evaluateToolGovernance triggers approval on dynamic predicate", async () => {
  const sensitiveTool = defineTool({
    name: "delete_db",
    description: "delete database",
    parameters: z.object({ dbName: z.string() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: (input) => input.dbName === "production",
    execute: () => "deleted",
  });

  const evalDev = await evaluateToolGovernance(sensitiveTool, { dbName: "dev" });
  assert.strictEqual(evalDev.requiresApproval, false);

  const evalProd = await evaluateToolGovernance(sensitiveTool, { dbName: "production" });
  assert.strictEqual(evalProd.requiresApproval, true);
  assert.ok(evalProd.reason?.includes("dynamic approval predicate"));
});

test("evaluateToolGovernance blocks execution when blockedRiskLevel threshold is met", async () => {
  const criticalTool = defineTool({
    name: "drop_all",
    description: "drop all tables",
    parameters: z.object({ confirm: z.boolean() }),
    riskLevel: RiskLevel.CRITICAL,
    execute: () => "dropped",
  });

  const evaluation = await evaluateToolGovernance(criticalTool, { confirm: true }, undefined, {
    blockedRiskLevel: RiskLevel.CRITICAL,
  });

  assert.strictEqual(evaluation.isBlocked, true);
  assert.strictEqual(evaluation.requiresApproval, false);
  assert.ok(evaluation.reason?.toLowerCase().includes("blocked"));
});

test("Agent execution loop handles interactive approval rejection feedback", async () => {
  const highRiskTool = defineTool({
    name: "high_risk_action",
    description: "Perform high risk action",
    parameters: z.object({ amount: z.number() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: () => true,
    execute: ({ amount }) => `executed $${amount}`,
  });

  const provider = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_123",
            type: "function",
            function: {
              name: "high_risk_action",
              arguments: JSON.stringify({ amount: 1000 }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
    {
      message: {
        role: "assistant",
        content: "Understood. I will not perform the transfer since it was rejected.",
      },
      finish_reason: "stop",
    },
  ]);

  const agent = new Agent({
    name: "TestAgent",
    provider,
    tools: [highRiskTool],
  });

  let callbackTriggered = false;

  const result = await agent.run({
    prompt: "Run high risk action",
    onApprovalRequest: async (request) => {
      callbackTriggered = true;
      assert.strictEqual(request.toolName, "high_risk_action");
      return {
        approved: false,
        humanFeedback: "Transfer exceeds authorized budget limit of $500.",
      };
    },
  });

  assert.strictEqual(callbackTriggered, true);
  assert.strictEqual(result.status, "completed");
  assert.strictEqual(
    result.text,
    "Understood. I will not perform the transfer since it was rejected.",
  );
});

test("Agent run pauses when approval is required but no handler is provided", async () => {
  const highRiskTool = defineTool({
    name: "high_risk_action",
    description: "Perform high risk action",
    parameters: z.object({ amount: z.number() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: () => true,
    execute: ({ amount }) => `executed $${amount}`,
  });

  const provider = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_456",
            type: "function",
            function: {
              name: "high_risk_action",
              arguments: JSON.stringify({ amount: 1000 }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
  ]);

  const agent = new Agent({
    name: "PauseAgent",
    provider,
    tools: [highRiskTool],
  });

  const pausedResult = await agent.run("Run high risk action");
  assert.strictEqual(pausedResult.status, "paused");
  assert.ok(pausedResult.pendingApproval);
  assert.strictEqual(pausedResult.pendingApproval?.toolName, "high_risk_action");
});
