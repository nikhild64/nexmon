import {
  AgentConsensus,
  AgentWorkflow,
  END_NODE,
  Provider,
  createAgent,
  loadEnv,
} from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 10: DAG Workflow Engine & Consensus ===\n");

  const apiKey = process.env.NEXMON_API_KEY;

  // Provider setup
  const provider: LLMProvider = apiKey
    ? new Provider({
        apiKey,
        baseUrl: process.env.NEXMON_BASE_URL,
        model: process.env.NEXMON_MODEL || "gpt-4o-mini",
      })
    : {
        name: "MockWorkflowProvider",
        model: "mock-model",
        async generate({ messages }) {
          const content = String(messages[messages.length - 1]?.content || "");
          if (content.includes("Reviewer")) {
            return {
              message: {
                role: "assistant",
                content: "APPROVED: Code meets security and architecture standards.",
              },
              finish_reason: "stop",
            };
          }
          return {
            message: {
              role: "assistant",
              content:
                "export function fib(n: number): number { return n <= 1 ? n : fib(n - 1) + fib(n - 2); }",
            },
            finish_reason: "stop",
          };
        },
        async *stream() {
          yield { delta: { content: "Workflow step" }, finish_reason: "stop" };
        },
      };

  // 1. Setup Agents
  const coderAgent = createAgent({
    name: "CoderAgent",
    instructions: "You are a software engineer. Write high performance code.",
    provider,
  });

  const reviewerAgent = createAgent({
    name: "ReviewerAgent",
    instructions: "You are a tech lead. Review code for correctness and security.",
    provider,
  });

  // 2. Build DAG Workflow Engine Pipeline
  console.log("--> 1. Building DAG Workflow Graph (Parse -> Code -> Review -> Router):");
  const workflow = new AgentWorkflow();

  workflow
    // Node 1: State handler function to parse input
    .addNode("parse_requirements", (state) => {
      console.log("   [Node 1: parse_requirements] Parsing incoming prompt...");
      return {
        taskName: "Fibonacci Calculation Function",
        language: "TypeScript",
      };
    })
    // Node 2: Agent node executing coding task
    .addNode("generate_code", coderAgent)
    // Node 3: Agent node reviewing code
    .addNode("review_code", reviewerAgent)
    // Edges
    .addEdge("parse_requirements", "generate_code")
    .addEdge("generate_code", "review_code")
    // Conditional router edge
    .addConditionalEdge("review_code", (state) => {
      const reviewOutput = String(state.review_code_output || "");
      if (reviewOutput.includes("APPROVED")) {
        console.log("   [Router Edge]: Review APPROVED -> Routing to END_NODE");
        return END_NODE;
      }
      console.log("   [Router Edge]: Review Failed -> Routing back to generate_code");
      return "generate_code";
    });

  // Execute Workflow
  const wfResult = await workflow.run({
    input: "Write a TypeScript function for Fibonacci sequence.",
  });

  console.log(`\n--> 2. Workflow Execution Completed (Status: ${wfResult.status}):`);
  console.log(`    Executed Nodes Sequence: [${wfResult.executedNodes.join(" -> ")}]`);
  console.log(`    Total Tokens Consumed: ${wfResult.totalUsage.total_tokens}`);

  // 3. Multi-Agent Worker-Reviewer Debate Loop via AgentConsensus
  console.log("\n--> 3. Running Multi-Agent Consensus Debate Loop (AgentConsensus.runDebate):");
  const debateResult = await AgentConsensus.runDebate({
    worker: coderAgent,
    reviewer: reviewerAgent,
    task: "Write a robust function to validate email address syntax in TypeScript.",
    maxIterations: 3,
  });

  console.log(`    Debate Approved: ${debateResult.approved}`);
  console.log(`    Total Iterations: ${debateResult.iterations}`);
  console.log(`    Final Consensus Solution:\n    ${debateResult.finalOutput.trim()}`);

  console.log("\n=== Workflow & Consensus Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
