import assert from "node:assert";
import { describe, it } from "node:test";
import {
  AgentConsensus,
  AgentSwarm,
  AgentWorkflow,
  END_NODE,
  createAgent,
} from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

const mockSwarmProvider: LLMProvider = {
  name: "MockSwarmProvider",
  model: "mock-model",
  async generate({ messages }) {
    const lastMsg = String(messages[messages.length - 1]?.content || "");
    if (lastMsg.includes("TriageAgent") || lastMsg.includes("Initial")) {
      return {
        message: {
          role: "assistant",
          content: "Transferring to BillingAgent",
          tool_calls: [
            {
              id: "call_hand_1",
              type: "function",
              function: {
                name: "transfer_to_billingagent",
                arguments: JSON.stringify({
                  reason: "Invoice query",
                  contextData: { invoiceId: "INV-1234" },
                }),
              },
            },
          ],
        },
        finish_reason: "tool_calls",
      };
    }
    return {
      message: { role: "assistant", content: "Billing handled successfully." },
      finish_reason: "stop",
    };
  },
  async *stream() {
    yield { delta: { content: "Mock response" }, finish_reason: "stop" };
  },
};

const mockDebateProvider: LLMProvider = {
  name: "MockDebateProvider",
  model: "mock-model",
  async generate({ messages }) {
    const lastMsg = String(messages[messages.length - 1]?.content || "");
    if (lastMsg.includes("Worker Solution")) {
      return {
        message: { role: "assistant", content: "APPROVED: Code is clean and complete." },
        finish_reason: "stop",
      };
    }
    return {
      message: { role: "assistant", content: "function test() { return true; }" },
      finish_reason: "stop",
    };
  },
  async *stream() {
    yield { delta: { content: "Debate step" }, finish_reason: "stop" };
  },
};

describe("Multi-Agent Orchestration & Workflow Engines", () => {
  describe("AgentSwarm", () => {
    it("executes peer handoff between agents in swarm", async () => {
      const triage = createAgent({
        name: "TriageAgent",
        instructions: "Route tasks",
        provider: mockSwarmProvider,
      });

      const billing = createAgent({
        name: "BillingAgent",
        instructions: "Handle billing",
        provider: mockSwarmProvider,
      });

      const swarm = new AgentSwarm([triage, billing]);
      const result = await swarm.run("Initial user prompt", {
        initialAgent: triage,
        maxHandoffs: 5,
      });

      assert.strictEqual(result.activeAgentName, "BillingAgent");
      assert.strictEqual(result.handoffCount, 1);
      assert.strictEqual(result.sharedContext.invoiceId, "INV-1234");
      assert.strictEqual(result.finalOutput, "Billing handled successfully.");
    });
  });

  describe("AgentWorkflow", () => {
    it("executes linear and conditional DAG workflow graph", async () => {
      const worker = createAgent({
        name: "WorkerAgent",
        provider: mockDebateProvider,
      });

      const workflow = new AgentWorkflow();
      workflow
        .addNode("start_step", (state) => ({ step1Done: true }))
        .addNode("worker_step", worker)
        .addEdge("start_step", "worker_step")
        .addConditionalEdge("worker_step", (state) => {
          assert.strictEqual(state.step1Done, true);
          return END_NODE;
        });

      const result = await workflow.run({ input: "Run workflow" });

      assert.strictEqual(result.status, "completed");
      assert.deepStrictEqual(result.executedNodes, ["start_step", "worker_step"]);
      assert.strictEqual(result.finalState.step1Done, true);
      assert.strictEqual(result.finalState.worker_step_output, "function test() { return true; }");
    });
  });

  describe("AgentConsensus", () => {
    it("runs Worker-Reviewer debate feedback loop", async () => {
      const worker = createAgent({ name: "Worker", provider: mockDebateProvider });
      const reviewer = createAgent({ name: "Reviewer", provider: mockDebateProvider });

      const debateRes = await AgentConsensus.runDebate({
        worker,
        reviewer,
        task: "Write unit test",
        maxIterations: 3,
      });

      assert.strictEqual(debateRes.approved, true);
      assert.strictEqual(debateRes.iterations, 1);
      assert.strictEqual(debateRes.finalOutput, "function test() { return true; }");
    });

    it("runs majority voting consensus across parallel agents", async () => {
      const agent1 = createAgent({ name: "Agent1", provider: mockDebateProvider });
      const agent2 = createAgent({ name: "Agent2", provider: mockDebateProvider });
      const synth = createAgent({ name: "Synthesizer", provider: mockDebateProvider });

      const votingRes = await AgentConsensus.runMajorityVoting({
        agents: [agent1, agent2],
        synthesizer: synth,
        prompt: "Summarize consensus",
      });

      assert.strictEqual(votingRes.individualOutputs.length, 2);
      assert.ok(votingRes.finalOutput.length > 0);
    });
  });
});
