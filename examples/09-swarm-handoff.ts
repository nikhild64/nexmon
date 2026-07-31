import { AgentSwarm, Provider, createAgent, loadEnv } from "../src/index.js";
import type { LLMProvider } from "../src/providers/base.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 09: Agent Swarm & Peer Handoffs ===\n");

  const apiKey = process.env.NEXMON_API_KEY;

  // Provider setup (uses real provider if NEXMON_API_KEY set, mock fallback otherwise)
  const provider: LLMProvider = apiKey
    ? new Provider({
        apiKey,
        baseUrl: process.env.NEXMON_BASE_URL,
        model: process.env.NEXMON_MODEL || "gpt-4o-mini",
      })
    : {
        name: "MockSwarmProvider",
        model: "mock-model",
        async generate({ messages }) {
          const lastMsg = String(messages[messages.length - 1]?.content || "");
          if (lastMsg.includes("Triage")) {
            return {
              message: {
                role: "assistant",
                content: "This request is about billing and invoice refunds.",
                tool_calls: [
                  {
                    id: "call_handoff_1",
                    type: "function",
                    function: {
                      name: "transfer_to_billingagent",
                      arguments: JSON.stringify({
                        reason: "User asking about refund on latest invoice",
                        contextData: { customerTier: "VIP", issueCategory: "billing" },
                      }),
                    },
                  },
                ],
              },
              finish_reason: "tool_calls",
            };
          }
          return {
            message: {
              role: "assistant",
              content: "BillingAgent: Refund of $150 processed for VIP customer successfully.",
            },
            finish_reason: "stop",
          };
        },
        async *stream() {
          yield { delta: { content: "Swarm step done" }, finish_reason: "stop" };
        },
      };

  // 1. Define specialized agents for Customer Support Swarm
  const triageAgent = createAgent({
    name: "TriageAgent",
    instructions:
      "You are the frontline triage agent. Categorize incoming user requests and hand off to BillingAgent or TechSupportAgent.",
    provider,
  });

  const billingAgent = createAgent({
    name: "BillingAgent",
    instructions: "You handle payment, invoice, and refund requests for users.",
    provider,
  });

  const techSupportAgent = createAgent({
    name: "TechSupportAgent",
    instructions:
      "You troubleshoot software bugs, API errors, and technical integration questions.",
    provider,
  });

  // 2. Initialize AgentSwarm
  const swarm = new AgentSwarm([triageAgent, billingAgent, techSupportAgent]);

  console.log(
    "--> 1. Swarm Initialized with agents: [TriageAgent, BillingAgent, TechSupportAgent]",
  );

  // 3. Run Swarm with initial user prompt
  console.log("\n--> 2. Running Swarm Execution:");
  const result = await swarm.run(
    "Hi, I was charged $150 twice on my credit card last week. Can I get a refund?",
    {
      initialAgent: triageAgent,
      maxHandoffs: 5,
    },
  );

  console.log("\n--> 3. Swarm Execution Result:");
  console.log(`    Final Active Agent: ${result.activeAgentName}`);
  console.log(`    Total Peer Handoffs: ${result.handoffCount}`);
  console.log(`    Shared Context: ${JSON.stringify(result.sharedContext)}`);
  console.log(`    Total Tokens: ${result.totalUsage.total_tokens}`);
  console.log(`\n    Final Response Output:\n    "${result.finalOutput}"`);

  console.log("\n=== Swarm Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
