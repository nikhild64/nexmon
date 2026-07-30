import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  AgentFleet,
  InMemoryTelemetry,
  InMemoryVectorStore,
  MemoryEventStore,
  MemoryShortTermStore,
  OpenAICompatibleProvider,
  ShortTermMemory,
  SubagentDelegationBridge,
  WorkingMemory,
  createAgent,
  createDelegationTool,
  createTelemetry,
  defineTool,
  loadEnv,
  logTokenConsumption,
  reconstructStateFromEvents,
  registerModelPricing,
} from "../src/index.js";

async function main() {
  console.log("===================================================================");
  console.log(" 🚀 NEXMON REAL-WORLD AUTONOMOUS RESEARCH & AUDIT AGENT DEMO");
  console.log("===================================================================\n");

  // 1. Automatically load environment variables from .env / .env.local
  loadEnv();

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL || "https://api.openai.com/v1";
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.warn("⚠️  No NEXMON_API_KEY found in process.env or .env.local.");
    console.warn("   Please set NEXMON_API_KEY in .env.local to run against live LLMs.\n");
  } else {
    console.log("✅ Loaded LLM Configuration:");

    console.log(`   - Model:   ${model}`);
    console.log(`   - BaseURL: ${baseUrl}\n`);
  }

  // Register custom pricing rate if using non-standard model endpoint
  registerModelPricing(model, 0.0005, 0.0015);

  // 2. Real-World Functional Tools (Real HTTP API & Local File I/O)
  const httpFetchTool = defineTool({
    name: "http_fetch",
    description: "Fetches live JSON or text data from a public Web URL endpoint.",
    parameters: z.object({
      url: z.string().url().describe("Target HTTP/HTTPS URL"),
    }),
    riskLevel: "LOW",
    execute: async ({ url }) => {
      console.log(`   🌐 [Tool: http_fetch] Sending live HTTP GET request to: ${url}`);
      const response = await fetch(url, {
        headers: { "User-Agent": "Nexmon-Agent/0.0.1" },
      });
      if (!response.ok) {
        throw new Error(
          `HTTP Request failed with status ${response.status}: ${response.statusText}`,
        );
      }
      const text = await response.text();
      return text.length > 1500 ? `${text.substring(0, 1500)}...\n[Output truncated]` : text;
    },
  });

  const readFileTool = defineTool({
    name: "read_file",
    description: "Reads file content from the local workspace directory.",
    parameters: z.object({
      filePath: z.string().describe("Relative or absolute file path to read"),
    }),
    riskLevel: "LOW",
    execute: async ({ filePath }) => {
      const resolved = path.resolve(process.cwd(), filePath);
      console.log(`   📂 [Tool: read_file] Reading file: ${resolved}`);
      if (!fs.existsSync(resolved)) {
        return `Error: File not found at path: ${filePath}`;
      }
      return fs.readFileSync(resolved, "utf-8");
    },
  });

  const writeReportTool = defineTool({
    name: "write_report",
    description: "Writes an audit summary report file to the local disk.",
    parameters: z.object({
      filename: z.string().describe("Output report filename"),
      content: z.string().describe("Markdown content of the report"),
    }),
    riskLevel: "HIGH",
    requiresApproval: () => true, // Triggers Human-In-The-Loop (HITL) authorization
    execute: async ({ filename, content }) => {
      const targetDir = path.join(process.cwd(), "dist", "reports");
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const targetPath = path.join(targetDir, filename);
      console.log(`   📝 [Tool: write_report] Writing report to: ${targetPath}`);
      fs.writeFileSync(targetPath, content, "utf-8");
      return `Report successfully saved to ${targetPath}`;
    },
  });

  // 3. Setup Architecture Infrastructure Primitives
  const eventStore = new MemoryEventStore();
  const telemetry = new InMemoryTelemetry();
  const otelTracer = createTelemetry({ serviceName: "real-world-audit-agent" });
  const vectorStore = new InMemoryVectorStore();
  const shortTermStore = new MemoryShortTermStore();
  const shortTermMemory = new ShortTermMemory(shortTermStore, "audit_session_001");
  const workingMemory = new WorkingMemory({
    maxContextTokens: 4000,
    maxToolResultLength: 2000,
    preserveSystemPrompt: true,
  });

  // Store initial session state in ShortTermMemory
  await shortTermMemory.set("session_started_at", new Date().toISOString());
  await shortTermMemory.set("lead_auditor", "Alice");

  // Seed Episodic Vector Memory
  await vectorStore.addDocuments([
    {
      id: "policy-01",
      text: "Security Policy: Public API responses must never leak internal database IDs or tokens.",
      metadata: { category: "compliance" },
    },
    {
      id: "policy-02",
      text: "Performance Guideline: HTTP GET requests should complete under 2000ms latency.",
      metadata: { category: "performance" },
    },
  ]);

  // 4. Initialize Real LLM Provider
  const provider = new OpenAICompatibleProvider({
    model,
    baseUrl,
    apiKey: apiKey || "dummy_key_if_unspecified",
  });

  // 5. Initialize Child Subagent for Deep Code Analysis
  const codeAuditorChild = createAgent({
    name: "CodeAuditorSubagent",
    instructions:
      "You are a specialized code auditing agent. Analyze inputs for security risks concisely.",
    provider,
    tools: [readFileTool],
    eventStore,
    telemetry,
  });

  const delegateAuditTool = createDelegationTool(codeAuditorChild, {
    name: "delegate_code_audit",
    description:
      "Delegates file reading and code security auditing to the child CodeAuditorSubagent.",
  });

  // 6. Initialize Main Autonomous Parent Agent
  const parentAgent = createAgent({
    name: "AutonomousAuditorAgent",
    instructions: `You are an enterprise Autonomous Security & API Auditor Agent built on Nexmon SDK.
When asked to perform an audit:
1. Fetch live API sample data using http_fetch from https://httpbin.org/json
2. Check security guidelines using episodic memory recall.
3. Write a summary markdown report using write_report.`,
    provider,
    tools: [httpFetchTool, readFileTool, writeReportTool, delegateAuditTool],
    maxSteps: 6,
    temperature: 0.2,
    eventStore,
    telemetry,
    workingMemory,
    shortTermMemory,
    vectorStore,
    governancePolicy: {
      blockedRiskLevel: "CRITICAL",
    },
    // Real Human-in-the-Loop approval handler callback
    onApprovalRequest: async (request) => {
      console.log(
        `\n   🔒 [HITL Approval Request] Tool: '${request.toolName}' (Risk Level: ${request.riskLevel})`,
      );
      console.log(
        `      Reason: ${request.reason || "High risk operation requires human confirmation."}`,
      );
      console.log("      Input arguments:", JSON.stringify(request.input));
      console.log("   👉 Authorizing operation: APPROVED.");
      return { approved: true, humanFeedback: "Approved write operation by Security Admin." };
    },
  });

  // 7. Perform Episodic Memory Recall prior to running task
  console.log("🧠 [Episodic Memory Recall] Querying compliance policies...");
  const recallResults = await parentAgent.recall("security policy API response leakage");
  console.log(`   Found ${recallResults.length} relevant policy document(s):`);
  for (const match of recallResults) {
    console.log(`   - Policy: "${match.document.text}" (Similarity: ${match.score.toFixed(3)})`);
  }

  // 8. Run Autonomous Agent Task Loop
  console.log("\n⚡ [Executing Autonomous Agent Run]");
  const runPrompt =
    "Please fetch live JSON data from https://httpbin.org/json, inspect it, and write a summary audit report named 'api-security-audit.md'.";

  if (!apiKey) {
    console.log(
      "   [Dry-Run Note] Skipping live network LLM call because NEXMON_API_KEY is not set.",
    );
    console.log("   Set NEXMON_API_KEY in .env.local to execute live API completion.");
  } else {
    try {
      const result = await parentAgent.run({
        prompt: runPrompt,
      });

      console.log("\n===================================================================");
      console.log(" 📊 AGENT RUN RESULTS SUMMARY");
      console.log("===================================================================");
      console.log(` Status:           ${result.status}`);
      console.log(` Final Output:     ${result.text || "(No direct text returned)"}`);
      console.log(` Steps Completed:  ${result.steps.length}`);
      console.log(
        ` Total Tokens:     ${result.usage.total_tokens} (Prompt: ${result.usage.prompt_tokens}, Completion: ${result.usage.completion_tokens})`,
      );
      console.log(` Estimated Cost:   $${result.usage.estimatedCostUsd} USD`);
      console.log(` Total Latency:    ${result.usage.totalDurationMs} ms`);

      // Log token consumption to token-consumption.log
      logTokenConsumption(result, {
        agentName: parentAgent.config.name,
        model,
        providerName: provider.name,
      });

      // 9. Inspect Event-Sourced Audit Log & Reconstruct State
      const events = await eventStore.getEvents(result.runId);
      console.log(`\n📜 [Event Store] Total Events Appended: ${events.length}`);
      for (const evt of events) {
        console.log(
          `   [Sequence #${evt.sequence}] Event: ${evt.type} (Step: ${evt.stepNumber || "N/A"})`,
        );
      }

      const reconstructedState = reconstructStateFromEvents(events);
      console.log(
        `\n🔁 [State Reduction] Reconstructed ${reconstructedState.messages.length} messages from immutable event log.`,
      );
    } catch (err) {
      console.error(
        "\n❌ Error during LLM Agent Execution:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  // 10. Telemetry Spans & Metrics Summary
  console.log("\n===================================================================");
  console.log(" 📈 TELEMETRY METRICS SUMMARY");
  console.log("===================================================================");
  const metrics = telemetry.getMetrics();
  console.log(` Total Runs:          ${metrics.runCount}`);
  console.log(` Total Step Spans:    ${metrics.stepCount}`);
  console.log(` Total LLM Spans:     ${metrics.llmCallCount}`);
  console.log(` Total Tool Spans:    ${metrics.toolCallCount}`);
  console.log(` Accumulated Cost:    $${metrics.totalEstimatedCostUsd} USD`);

  console.log("\nSpans Collected in Memory:");
  for (const span of telemetry.spans) {
    console.log(` - Span [${span.name}] Status: ${span.status} (TraceID: ${span.context.traceId})`);
  }

  await otelTracer.shutdown();
  await telemetry.shutdown();

  console.log("\n===================================================================");
  console.log(" 🎉 REAL-WORLD DEMO COMPLETE");
  console.log("===================================================================");
}

main().catch((err) => {
  console.error("Fatal Error in Real-World Agent Demo:", err);
  process.exit(1);
});
