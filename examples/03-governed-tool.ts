import readline from "node:readline/promises";
import { z } from "zod";
import { Agent, OpenAIProvider, RiskLevel, defineTool, loadEnv } from "../src/index.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Phase 2: Tool Governance & HITL Demonstration ===\n");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "[Notice] No API key detected. Set NEXMON_API_KEY=your_key in .env to run against live LLM endpoints.",
    );
    return;
  }

  const provider = new OpenAIProvider({
    apiKey,
    baseUrl,
    model,
  });

  // 1. Safe LOW risk tool (auto-executes without approval)
  const getAccountBalance = defineTool({
    name: "get_account_balance",
    description: "Get the current balance for an account.",
    parameters: z.object({
      accountId: z.string().describe("The account ID"),
    }),
    riskLevel: RiskLevel.LOW,
    execute: async ({ accountId }) => {
      console.log(`[TOOL EXECUTING] get_account_balance for ${accountId}`);
      return { accountId, balance: 1500, currency: "USD" };
    },
  });

  // 2. Sensitive HIGH risk tool with dynamic predicate
  const transferFunds = defineTool({
    name: "transfer_funds",
    description: "Transfer money to another account.",
    parameters: z.object({
      recipientAccountId: z.string().describe("Recipient account ID"),
      amount: z.number().describe("Amount to transfer"),
    }),
    riskLevel: RiskLevel.HIGH,
    requiresApproval: async ({ amount }) => {
      // Require human approval for any transfer over $100
      return amount > 100;
    },
    execute: async ({ recipientAccountId, amount }) => {
      console.log(`[TOOL EXECUTING] transfer_funds: $${amount} -> ${recipientAccountId}`);
      return { status: "success", txId: `tx_${Date.now()}`, recipientAccountId, amount };
    },
  });

  const agent = new Agent({
    name: "FinancialAssistant",
    instructions:
      "You are a helpful financial assistant. Use tools when needed to fulfill user requests.",
    provider,
    tools: [getAccountBalance, transferFunds],
    governancePolicy: {
      minApprovalRiskLevel: RiskLevel.HIGH,
    },
  });

  console.log("--- Test 1: Querying balance (LOW risk tool - auto allowed) ---");
  const result1 = await agent.run("What is the balance for account ACC_123?");
  console.log("Agent Response 1:", result1.text);
  console.log("Status:", result1.status);
  console.log();

  const isInteractiveTTY = process.stdin.isTTY;

  if (isInteractiveTTY) {
    console.log("--- Test 2: Interactive Terminal HITL Prompt (Real Human Input) ---");
    const result2 = await agent.run({
      prompt: "Please transfer $750 to account ACC_888.",
      onApprovalRequest: async (request) => {
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout,
        });

        console.log("\n🚨 [INTERACTIVE HITL APPROVAL REQUIRED]");
        console.log(`  - Tool Name : ${request.toolName}`);
        console.log(`  - Risk Level: ${request.riskLevel}`);
        console.log("  - Arguments :", JSON.stringify(request.input));
        console.log(`  - Reason    : ${request.reason}`);

        const answer = await rl.question("\nApprove execution of this tool call? (y/N): ");

        if (answer.trim().toLowerCase() === "y" || answer.trim().toLowerCase() === "yes") {
          rl.close();
          return { approved: true };
        }

        const feedback = await rl.question("Enter feedback for the LLM (e.g. limit is $500): ");
        rl.close();

        return {
          approved: false,
          humanFeedback: feedback || "Tool call rejected by human operator.",
        };
      },
    });

    console.log("\nAgent Final Response:", result2.text);
    console.log("Status:", result2.status);
  } else {
    console.log(
      "--- Test 2: Programmatic HITL Approval Handler (Simulated Rejection for CI/Test) ---",
    );
    const result2 = await agent.run({
      prompt: "Please transfer $750 to account ACC_888.",
      onApprovalRequest: async (request) => {
        console.log("\n🚨 [HITL APPROVAL REQUEST DETECTED]");
        console.log(`  - Tool: ${request.toolName}`);
        console.log(`  - Risk Level: ${request.riskLevel}`);
        console.log("  - Input:", JSON.stringify(request.input));
        console.log(`  - Reason: ${request.reason}`);

        const input = request.input as { amount?: number };
        if (input.amount && input.amount > 500) {
          console.log(
            "  -> [HUMAN DECISION]: REJECT (Amount exceeds single transfer limit of $500)\n",
          );
          return {
            approved: false,
            humanFeedback:
              "Transfer amount $750 exceeds maximum allowable single transfer limit of $500. Please ask the user if they want to transfer $500 instead.",
          };
        }

        console.log("  -> [HUMAN DECISION]: APPROVED\n");
        return { approved: true };
      },
    });

    console.log("Agent Response 2 (After Human Rejection & Self-Correction):", result2.text);
    console.log("Status:", result2.status);
  }

  console.log("\n=== Phase 2 Demonstration Complete ===");
}

main().catch(console.error);
