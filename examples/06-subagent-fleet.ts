import { z } from "zod";
import {
  AgentFleet,
  MCPClient,
  OpenAICompatibleProvider,
  SubagentDelegationBridge,
  createAgent,
  createDelegationTool,
  defineTool,
  getToolsFromMCPClient,
  loadEnv,
} from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Phase 5: MCP Client & Subagent Fleet Infrastructure Example ===\n");

  const apiKey = process.env.NEXMON_API_KEY;

  // Use local mock LLM provider if no API key is set, otherwise OpenAICompatibleProvider
  const provider: LLMProvider = apiKey
    ? new OpenAICompatibleProvider({
        apiKey,
        baseUrl: process.env.NEXMON_BASE_URL,
        model: process.env.NEXMON_MODEL || "gpt-4o-mini",
      })
    : {
        name: "MockProvider",
        model: "mock-model",
        async generate() {
          return {
            message: {
              role: "assistant",
              content: "Subagent fleet processing completed successfully.",
            },
            finish_reason: "stop",
          };
        },
        async *stream() {
          yield {
            delta: { content: "Subagent fleet processing completed successfully." },
            finish_reason: "stop",
          };
        },
      };

  // 1. Create specialized child subagents
  const researcherAgent = createAgent({
    name: "ResearcherAgent",
    instructions:
      "You are an expert researcher. Perform deep analysis and return concise summaries.",
    provider,
  });

  const coderAgent = createAgent({
    name: "CoderAgent",
    instructions: "You are a senior software engineer. Write clean TypeScript/JavaScript code.",
    provider,
  });

  console.log("--> 1. Subagent Fleet Initialized:");
  console.log("    - Specialized Researcher Subagent");
  console.log("    - Specialized Coder Subagent");

  // 2. Direct Delegation via Agent.prototype.delegate
  console.log("\n--> 2. Direct Subagent Delegation (Isolated Context Window):");
  const delegationRes = await SubagentDelegationBridge.delegate({
    agent: researcherAgent,
    input: "Explain the core concept of qubits in quantum computing.",
  });

  console.log("    Subagent:", delegationRes.subagentName);
  console.log("    Status:", delegationRes.status);
  console.log("    Output:", delegationRes.output);

  // 3. Dynamic Subagent Tools (Wrapping Subagents into Callable Tools)
  console.log("\n--> 3. Dynamic Delegation Tools Creation:");
  const researchTool = createDelegationTool(researcherAgent, {
    name: "delegate_research",
    description: "Delegates research tasks to the specialized research subagent.",
  });

  const coderTool = createDelegationTool(coderAgent, {
    name: "delegate_coding",
    description: "Delegates software coding tasks to the specialized coder subagent.",
  });

  // Create Parent Orchestrator Agent equipped with subagent tools
  const parentAgent = createAgent({
    name: "ParentOrchestrator",
    instructions:
      "You are a lead manager agent. Break down user goals and delegate to subagent tools.",
    provider,
    tools: [researchTool, coderTool],
  });

  console.log(
    `    Parent Agent standard tools registered: [${parentAgent.config.tools?.map((t) => t.name).join(", ")}]`,
  );

  // 4. Parallel Fleet Execution via AgentFleet.runParallel
  console.log("\n--> 4. Parallel Fleet Manager Execution (AgentFleet.runParallel):");
  const fleetResult = await AgentFleet.runParallel([
    {
      id: "task_research_1",
      agent: researcherAgent,
      input: "Summarize top 3 benefits of event sourcing.",
    },
    {
      id: "task_code_1",
      agent: coderAgent,
      input: "Write a TypeScript function to calculate Fibonacci sequence.",
    },
  ]);

  console.log(
    `    Completed ${fleetResult.results.length} parallel fleet tasks. Errors: ${fleetResult.hasErrors}`,
  );
  for (const taskRes of fleetResult.results) {
    console.log(
      `    - Task [${taskRes.taskId}] by ${taskRes.agentName}: ${taskRes.result.output.trim()}`,
    );
  }

  console.log("\n=== Phase 5 Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
