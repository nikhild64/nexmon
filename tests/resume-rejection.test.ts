import assert from "node:assert";
import { test } from "node:test";
import { z } from "zod";
import { Agent, RiskLevel, defineTool, MemoryEventStore } from "../src/index.js";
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

test("resume() with rejection pushes rejection feedback and continues execution", async () => {
  const transferTool = defineTool({
    name: "transfer_funds",
    description: "Transfer money",
    parameters: z.object({ to: z.string(), amount: z.number() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: () => true,
    execute: ({ to, amount }) => `Transferred $${amount} to ${to}`,
  });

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

  const agent = new Agent({
    name: "RejectionTestAgent",
    provider: providerInitial,
    tools: [transferTool],
  });

  // Run the agent - it should pause for approval
  const initialResult = await agent.run({ prompt: "Transfer 100 to Alice" });
  assert.strictEqual(initialResult.status, "paused");
  assert.ok(initialResult.pendingApproval);

  // Resume with rejection
  const providerResume = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "Transfer was rejected by the user. No funds were moved.",
      },
      finish_reason: "stop",
    },
  ]);

  // Update the agent's provider for the resume
  agent.config.provider = providerResume;

  const resumedResult = await agent.resume(initialResult, {
    approved: false,
    reason: "User denied the transfer for security reasons.",
  });

  assert.strictEqual(resumedResult.status, "completed");
  assert.ok(
    resumedResult.text.includes("rejected"),
    "Final text should mention the rejection",
  );
});

test("resume() with rejection and human feedback includes feedback in message", async () => {
  const deleteTool = defineTool({
    name: "delete_file",
    description: "Delete a file",
    parameters: z.object({ path: z.string() }),
    riskLevel: RiskLevel.CRITICAL,
    requiresApproval: () => true,
    execute: ({ path }) => `Deleted ${path}`,
  });

  const providerInitial = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_del_1",
            type: "function",
            function: {
              name: "delete_file",
              arguments: JSON.stringify({ path: "/important/file.txt" }),
            },
          },
        ],
      },
      finish_reason: "tool_calls",
    },
  ]);

  const agent = new Agent({
    name: "FeedbackTestAgent",
    provider: providerInitial,
    tools: [deleteTool],
  });

  const initialResult = await agent.run({ prompt: "Delete /important/file.txt" });
  assert.strictEqual(initialResult.status, "paused");

  // Resume with rejection and human feedback
  const providerResume = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "Understood. The file deletion was cancelled per your instructions.",
      },
      finish_reason: "stop",
    },
  ]);

  agent.config.provider = providerResume;

  const resumedResult = await agent.resume(initialResult, {
    approved: false,
    humanFeedback: "Please do not delete critical system files.",
  });

  assert.strictEqual(resumedResult.status, "completed");
  // Check that the rejection feedback was added to messages
  const toolMessages = resumedResult.messages.filter((m) => m.role === "tool");
  assert.ok(toolMessages.length > 0, "Should have tool messages with rejection feedback");
  const rejectionMsg = toolMessages.find((m) => m.content?.includes("REJECTED"));
  assert.ok(rejectionMsg, "Should contain a rejection message");
  assert.ok(
    rejectionMsg?.content?.includes("Please do not delete critical system files."),
    "Should include the human feedback",
  );
});

test("resumeFromStore with rejection reconstructs state and continues with rejection feedback", async () => {
  const transferTool = defineTool({
    name: "transfer_funds",
    description: "Transfer money",
    parameters: z.object({ to: z.string(), amount: z.number() }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: () => true,
    execute: ({ to, amount }) => `Transferred $${amount} to ${to}`,
  });

  const store = new MemoryEventStore();
  const runId = "run_rejection_store_test";

  const providerInitial = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "call_trans_rej",
            type: "function",
            function: {
              name: "transfer_funds",
              arguments: JSON.stringify({ to: "Bob", amount: 500 }),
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
  const initialResult = await agent1.run({ runId, prompt: "Transfer 500 to Bob" });
  assert.strictEqual(initialResult.status, "paused");

  // Simulate process crash: new agent with rejection
  const providerResume = new MockLLMProvider([
    {
      message: {
        role: "assistant",
        content: "The transfer to Bob was rejected. No action taken.",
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

  // Resume from store with rejection
  const resumedResult = await agent2.resumeFromStore({
    runId,
    eventStore: store,
    decision: { approved: false, reason: "Insufficient funds." },
  });

  assert.strictEqual(resumedResult.status, "completed");
  assert.ok(
    resumedResult.text.includes("rejected"),
    "Final text should mention the rejection",
  );

  // Verify the rejection was recorded in the event store
  const finalEvents = await store.getEvents(runId);
  const resolvedEvent = finalEvents.find((e) => e.type === "approval_resolved");
  assert.ok(resolvedEvent, "Should have an approval_resolved event");
  assert.strictEqual(
    resolvedEvent!.payload.decision.approved,
    false,
    "Decision should be recorded as rejected",
  );
});