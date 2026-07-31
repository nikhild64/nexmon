/* ==========================================================================
   Nexmon DX Documentation & Interactive Playground — Application Logic
   ========================================================================== */

// --- Runnable Examples Database ---
const EXAMPLES = [
  {
    id: "01-basic-agent",
    title: "01. Basic Agent",
    desc: "Core createAgent() loop with custom instructions, prompt execution, and standard tools.",
    code: `import { createAgent, defineTool, z } from "nexmon";

const agent = createAgent({
  name: "WeatherAssistant",
  instructions: "You are a helpful assistant providing weather updates.",
  tools: [
    defineTool({
      name: "getWeather",
      description: "Get temperature for a given city",
      schema: z.object({ city: z.string() }),
      riskLevel: "LOW",
      handler: async ({ city }) => ({ city, temp: "22°C", condition: "Sunny" })
    })
  ]
});

const result = await agent.run("What's the weather like in Tokyo?");
console.log("Agent Output:", result.output);`,
  },
  {
    id: "02-custom-baseurl",
    title: "02. Custom Provider BaseURL",
    desc: "Connecting Nexmon to custom OpenAI-compatible endpoints (Ollama, DeepSeek, vLLM, Groq).",
    code: `import { createAgent, OpenAICompatProvider } from "nexmon";

const customProvider = new OpenAICompatProvider({
  baseUrl: process.env.NEXMON_BASE_URL || "http://localhost:11434/v1",
  apiKey: process.env.NEXMON_API_KEY || "ollama",
  model: "llama3.2"
});

const agent = createAgent({
  name: "LocalLLMAgent",
  provider: customProvider,
  instructions: "You run entirely locally using Ollama!"
});

const response = await agent.run("Summarize the benefits of local LLM inference.");
console.log(response.output);`,
  },
  {
    id: "03-governed-tool",
    title: "03. Governed High-Risk Tool (HITL)",
    desc: "Human-in-the-loop approval predicates and risk-level governance for critical tools.",
    code: `import { createAgent, defineTool, z } from "nexmon";

const deleteDatabaseTool = defineTool({
  name: "deleteDatabaseTable",
  description: "Deletes a database table irreversibly",
  schema: z.object({ tableName: z.string() }),
  riskLevel: "CRITICAL",
  requiresApproval: ({ tableName }) => tableName.startsWith("prod_"),
  handler: async ({ tableName }) => ({ status: "deleted", table: tableName })
});

const agent = createAgent({
  name: "DBAdminAgent",
  tools: [deleteDatabaseTool],
  onApprovalRequired: async (event) => {
    console.log(\`⚠️ Approval Required for tool: \${event.toolName}\`, event.input);
    return true; // Human grants approval
  }
});

await agent.run("Drop table prod_users");`,
  },
  {
    id: "04-time-travel-replay",
    title: "04. Time-Travel & Replay",
    desc: "Event-sourced audit trail with full execution replay and state deterministic reconstruction.",
    code: `import { createAgent, EventBus } from "nexmon";

const eventBus = new EventBus();
eventBus.on("event", (evt) => {
  console.log(\`[EVENT \${evt.timestamp}] \${evt.type}\`, evt.payload);
});

const agent = createAgent({
  name: "AuditedAgent",
  eventBus
});

const res = await agent.run("Process order #1042");
console.log("Recorded Events Count:", agent.getEventLog().length);`,
  },
  {
    id: "05-tiered-memory",
    title: "05. Tiered Memory Engine",
    desc: "Combining ShortTerm conversation memory, LongTerm key-value state, and Vector similarity memory.",
    code: `import { createAgent, ShortTermMemory, LongTermMemory, VectorMemoryBackend } from "nexmon";

const agent = createAgent({
  name: "MemoryAgent",
  memory: {
    shortTerm: new ShortTermMemory({ maxMessages: 20 }),
    longTerm: new LongTermMemory(),
    vector: new VectorMemoryBackend()
  }
});

await agent.rememberFact("user_preference", "Prefers TypeScript over JavaScript");
const pref = await agent.recallFact("user_preference");
console.log("Recalled Fact:", pref);`,
  },
  {
    id: "06-subagent-fleet",
    title: "06. SubAgent Fleet",
    desc: "Orchestrating specialized worker agents under a master supervisor agent.",
    code: `import { createAgent, SubAgentFleet } from "nexmon";

const researcher = createAgent({ name: "Researcher", instructions: "Gathers raw facts." });
const writer = createAgent({ name: "Writer", instructions: "Synthesizes prose." });

const fleet = new SubAgentFleet({
  supervisor: createAgent({ name: "Editor" }),
  workers: [researcher, writer]
});

const output = await fleet.execute("Draft a report on quantum computing.");
console.log("Fleet Output:", output);`,
  },
  {
    id: "07-opentelemetry-hardening",
    title: "07. OpenTelemetry Tracing",
    desc: "Exporting agent spans, token usage metrics, and tool execution traces to OTel collectors.",
    code: `import { createAgent, TelemetryManager } from "nexmon";

const telemetry = new TelemetryManager({
  serviceName: "nexmon-agent-service",
  exportEndpoint: "http://localhost:4318/v1/traces"
});

const agent = createAgent({
  name: "TelemetryAgent",
  telemetry
});

await agent.run("Analyze log telemetry");`,
  },
  {
    id: "08-real-life-autonomous-agent",
    title: "08. Real-Life Autonomous Agent",
    desc: "Full-fledged autonomous agent with web search, file system operations, and self-healing error recovery.",
    code: `import { createAgent, FileOps, HttpTools } from "nexmon";

const agent = createAgent({
  name: "DevOpsAgent",
  tools: [...FileOps, ...HttpTools],
  instructions: "Autonomously inspect repository files, fetch latest release metadata, and generate release notes."
});

const result = await agent.run("Inspect package.json and write summary to RELEASE_NOTES.md");
console.log("Result:", result.output);`,
  },
  {
    id: "09-swarm-handoff",
    title: "09. Swarm Dynamic Handoff",
    desc: "Dynamic agent-to-agent delegation based on conversation turn evaluation.",
    code: `import { createAgent, SwarmHandoff } from "nexmon";

const triageAgent = createAgent({ name: "Triage" });
const billingAgent = createAgent({ name: "BillingSpecialist" });

const swarm = new SwarmHandoff({
  initialAgent: triageAgent,
  handoffRules: [
    { targetAgent: billingAgent, condition: "User asks about invoices or payment." }
  ]
});

await swarm.dispatch("I have a billing inquiry regarding invoice #992.");`,
  },
  {
    id: "10-workflow-dag",
    title: "10. Workflow DAG Execution",
    desc: "Graph-based deterministic execution pipeline connecting agent tasks in parallel and series.",
    code: `import { WorkflowDAG, createAgent } from "nexmon";

const dag = new WorkflowDAG();
dag.addStep("step1", async () => ({ data: "raw metrics" }));
dag.addStep("step2", async ({ step1 }) => ({ summary: "analyzed " + step1.data }));

const finalResult = await dag.run();
console.log(finalResult);`,
  },
  {
    id: "11-security-guardrails",
    title: "11. Security Guardrails & PII Redaction",
    desc: "Prompt injection filtering, PII sanitization, and output safety verification.",
    code: `import { createAgent, SecurityGuardrail } from "nexmon";

const guardrail = new SecurityGuardrail({
  blockPromptInjection: true,
  redactPII: true,
  customRules: [(input) => !input.includes("DROP DATABASE")]
});

const agent = createAgent({
  name: "SecureAgent",
  guardrails: [guardrail]
});

await agent.run("My email is user@example.com, please assist.");`,
  },
  {
    id: "12-mcp-server-export",
    title: "12. MCP Server Export",
    desc: "Exporting Nexmon tools and agents directly as Model Context Protocol (MCP) servers.",
    code: `import { MCPServerExporter, defineTool, z } from "nexmon";

const tool = defineTool({
  name: "calculateTax",
  description: "Calculates sales tax",
  schema: z.object({ amount: z.number() }),
  handler: async ({ amount }) => ({ tax: amount * 0.15 })
});

const mcpServer = new MCPServerExporter({
  name: "TaxMCPServer",
  tools: [tool]
});

await mcpServer.listenStdio();`,
  },
  {
    id: "13-standard-tools",
    title: "13. Standard Tools Suite",
    desc: "Out-of-the-box standard tools for filesystem, HTTP requests, code interpretation, and math.",
    code: `import { createAgent, StandardTools } from "nexmon";

const agent = createAgent({
  name: "ToolboxAgent",
  tools: StandardTools
});

await agent.run("Calculate 15% tip on $85.50 and save result to tip.txt");`,
  },
  {
    id: "14-file-creator-agent",
    title: "14. File Creator Agent",
    desc: "Automated document and code scaffolding agent.",
    code: `import { createAgent, FileOps } from "nexmon";

const agent = createAgent({
  name: "FileCreator",
  tools: FileOps
});

await agent.run("Create a new configuration file config.json with production settings.");`,
  },
  {
    id: "15-structured-output",
    title: "15. Structured Output Validation",
    desc: "Enforcing strict Zod schema compliance for JSON response parsing.",
    code: `import { createAgent, z } from "nexmon";

const UserProfileSchema = z.object({
  username: z.string(),
  role: z.enum(["admin", "user", "guest"]),
  skills: z.array(z.string())
});

const agent = createAgent({
  name: "StructuredAgent",
  responseSchema: UserProfileSchema
});

const result = await agent.run("Generate a profile for a senior DevOps engineer");
console.log("Validated Schema Object:", result.structuredOutput);`,
  },
  {
    id: "16-streaming-agent",
    title: "16. Real-Time Token Streaming",
    desc: "Streaming agent responses and event log updates with async iterators.",
    code: `import { createAgent } from "nexmon";

const agent = createAgent({
  name: "StreamingAgent"
});

const stream = await agent.runStream("Explain quantum entanglement in 3 sentences.");
for await (const chunk of stream) {
  process.stdout.write(chunk.delta);
}`,
  },
  {
    id: "17-cli-generated-agent",
    title: "17. CLI Scaffolded Agent Project",
    desc: "Scaffolding full-stack agent applications via nexmon create CLI.",
    code: `// Run in terminal:
// npx create-nexmon my-agent-app

import { createAgent } from "nexmon";

const agent = createAgent({
  name: "ScaffoldedAgent"
});

console.log("Agent scaffolded successfully!");`,
  },
  {
    id: "18-pdf-rag-agent",
    title: "18. PDF & Document RAG Agent",
    desc: "Parsing PDF documents, chunking text, generating embeddings, and querying vector index.",
    code: `import { createAgent, createRAGTool, readPdfTool } from "nexmon";

const ragTool = createRAGTool({ toolName: "search_documents" });
const ragAgent = createAgent({
  name: "PDFDocAgent",
  tools: [ragTool, readPdfTool],
  instructions: "Answer user queries accurately based on loaded PDF documents."
});

const answer = await ragAgent.run("What are the system requirements listed in the manual?");
console.log(answer.text);`,
  },
  {
    id: "19-typed-context-di",
    title: "19. Typed Context DI",
    desc: "Passing strongly typed application context into tools via AgentConfig<TContext>.",
    code: `import { createAgent, defineTool, z } from "nexmon";

interface AppContext {
  userId: string;
  role: string;
}

const getUserProfileTool = defineTool<z.ZodTypeAny, any, AppContext>({
  name: "get_user_profile",
  description: "Fetches user profile using injected AppContext",
  parameters: z.object({}),
  execute: async (_input, context) => {
    const ctx = context?.context;
    return { userId: ctx?.userId, role: ctx?.role };
  }
});

const agent = createAgent<AppContext>({
  name: "ProfileAgent",
  tools: [getUserProfileTool],
  context: { userId: "usr_99", role: "admin" }
});

const result = await agent.run("Fetch my profile");
console.log(result.text);`,
  },
  {
    id: "20-parallel-tools",
    title: "20. Parallel Tool Execution",
    desc: "Executing multiple LLM tool calls concurrently using Promise.allSettled().",
    code: `import { createAgent, defineTool, z } from "nexmon";

const stockTool = defineTool({
  name: "fetchStock",
  parameters: z.object({ symbol: z.string() }),
  execute: async ({ symbol }) => ({ symbol, price: 185.5 })
});

const cryptoTool = defineTool({
  name: "fetchCrypto",
  parameters: z.object({ coin: z.string() }),
  execute: async ({ coin }) => ({ coin, price: 65000 })
});

const agent = createAgent({
  name: "MarketAgent",
  tools: [stockTool, cryptoTool],
  parallelToolExecution: true
});

const result = await agent.run("Check AAPL and BTC simultaneously.");
console.log(result.text);`,
  },
  {
    id: "21-token-budget",
    title: "21. Token Budget Hard Caps",
    desc: "Setting max prompt/completion/total token limits that trigger budget_exceeded status.",
    code: `import { createAgent } from "nexmon";

const agent = createAgent({
  name: "BudgetAgent",
  tokenBudget: { maxTotalTokens: 100 }
});

const result = await agent.run("Write an extensive 2000 word report on quantum mechanics.");
console.log("Run Status:", result.status); // "budget_exceeded"`,
  },
  {
    id: "22-dry-run-simulation",
    title: "22. Dry Run Simulation Mode",
    desc: "Intercepting tool calls safely without executing real side-effects (dryRun: true).",
    code: `import { createAgent, defineTool, z } from "nexmon";

const deleteTableTool = defineTool({
  name: "delete_table",
  parameters: z.object({ tableName: z.string() }),
  execute: async () => { throw new Error("Real deletion blocked!"); }
});

const agent = createAgent({ name: "DBAgent", tools: [deleteTableTool] });

const simResult = await agent.run({
  prompt: "Delete staging table",
  dryRun: true,
  dryRunMocks: { delete_table: { success: true, isMock: true } }
});

console.log("Tool execution intercepted safely!", simResult.text);`,
  },
  {
    id: "23-on-event-streaming",
    title: "23. Real-Time Push Event Streaming",
    desc: "Subscribing directly to push-based AgentEvents via onEvent callback.",
    code: `import { createAgent } from "nexmon";

const agent = createAgent({ name: "LiveAgent" });

await agent.run({
  prompt: "Analyze repository status",
  onEvent: (event) => {
    console.log(\`⚡ [EVENT \${event.sequence}] \${event.type}\`);
  }
});`,
  },
  {
    id: "19-complete-all-in-one-agent",
    title: "19. Complete All-in-One Enterprise Agent",
    desc: "Flagship example combining LLM Provider, Governed HITL Tools, Tiered Memory, Vector RAG, Event Audit Replay, Telemetry, Security Guardrails, Fleet Orchestration, and MCP Exporter.",
    code: `import {
  createAgent,
  defineTool,
  OpenAICompatProvider,
  ShortTermMemory,
  VectorIndex,
  EventBus,
  SubAgentFleet,
  TelemetryManager,
  SecurityGuardrail,
  MCPServerExporter,
  replayAgentState,
  z
} from "nexmon";

// --- [OPTIONAL: Include only if you want OpenTelemetry tracing] ---
const telemetry = new TelemetryManager({
  serviceName: "enterprise-agent-suite",
  exportEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || "http://localhost:4318/v1/traces"
});

// --- [OPTIONAL: Include only if you want security guardrails & PII redaction] ---
const guardrail = new SecurityGuardrail({
  blockPromptInjection: true,
  redactPII: true,
  customRules: [(input) => !input.includes("DROP DATABASE")]
});

// --- [OPTIONAL: Include only if you want real-time event bus audit streams] ---
const eventBus = new EventBus();
eventBus.on("event", (evt) => {
  console.log(\`[AUDIT EVENT \${evt.timestamp}] \${evt.type}\`, evt.payload);
});

// --- [OPTIONAL: Custom LLM Provider Endpoint (Defaults to OpenAI if omitted)] ---
const provider = new OpenAICompatProvider({
  baseUrl: process.env.NEXMON_BASE_URL || "http://localhost:11434/v1",
  apiKey: process.env.NEXMON_API_KEY || "ollama",
  model: process.env.NEXMON_MODEL || "llama3.2"
});

// --- [OPTIONAL: Governed Tool with Human Approval (HITL)] ---
const deployProductionService = defineTool({
  name: "deployService",
  description: "Deploys a microservice container to production cluster",
  schema: z.object({ serviceName: z.string(), imageTag: z.string() }),
  riskLevel: "CRITICAL",
  requiresApproval: ({ imageTag }) => imageTag.includes("latest") || imageTag.includes("prod"),
  handler: async ({ serviceName, imageTag }) => {
    return { status: "deployed", service: serviceName, tag: imageTag, deployedAt: new Date().toISOString() };
  }
});

// --- [OPTIONAL: Include only if you want Vector RAG or Mem0 / PGVector memory] ---
const vectorStore = new VectorIndex();
await vectorStore.addDocuments([
  { id: "doc-1", text: "Production release rule: Always require HITL approval for prod deployments." }
]);

// --- [CORE RUNTIME: Instantiate Agent with desired modules] ---
const masterAgent = createAgent({
  name: "MasterDevOpsAgent",
  instructions: "You are an enterprise DevOps supervisor orchestrating secure infrastructure deployments.",
  provider,
  tools: [deployProductionService],
  shortTermMemory: new ShortTermMemory({ maxMessages: 20 }), // Optional sliding window
  vectorStore, // Optional RAG store
  telemetry,   // Optional OTel manager
  guardrails: [guardrail], // Optional guardrails
  responseSchema: z.object({ // Optional Zod structured output
    actionTaken: z.string(),
    deploymentStatus: z.enum(["APPROVED", "REJECTED", "SUCCESS"]),
    summary: z.string()
  }),
  onApprovalRequest: async (request) => { // Optional HITL callback
    console.log(\`⚠️ HITL Approval Intercepted for Tool: \${request.toolName}\`, request.input);
    return { approved: true }; // Human grants approval
  }
});

// --- [OPTIONAL: Include only if orchestrating subagents] ---
const workerResearcher = createAgent({ name: "K8sInspector", instructions: "Inspects cluster pods and logs." });
const fleet = new SubAgentFleet({
  supervisor: masterAgent,
  workers: [workerResearcher]
});

// --- [EXECUTION: Multi-turn agent run] ---
console.log("🚀 Executing Master Fleet Task...");
const result = await masterAgent.chat("Deploy service auth-api with imageTag prod-v2.1");
console.log("Resulting Structured Output:", result.structuredOutput);

// --- [OPTIONAL: Reconstruct deterministic state from event log] ---
const auditState = replayAgentState(masterAgent.getEventLog());
console.log(\`Audit Trail Verified: \${auditState.messages.length} messages processed.\`);

// --- [OPTIONAL: Include only if exporting tools as Model Context Protocol (MCP) server] ---
const mcpServer = new MCPServerExporter({
  name: "EnterpriseDevOpsMCPServer",
  version: "1.0.0",
  tools: [deployProductionService]
});
console.log("🔌 MCP Server initialized and ready for stdio/SSE connections.");`,
  },
];

// --- Search Database ---
const API_REFS = [
  {
    name: "npx nexmon (Web Agent Studio)",
    category: "Scaffolding & CLI",
    type: "tool",
    snippet:
      "Interactive ChaibookLM Web Studio UI for configuring providers, modules, memory stores, Zod tools, and MCP servers.",
  },
  {
    name: "npx nexmon create (CLI Scaffolder)",
    category: "Scaffolding & CLI",
    type: "tool",
    snippet:
      "Terminal CLI wizard and non-interactive project generator for scaffolding complete TypeScript agents.",
  },
  {
    name: "createAgent",
    category: "Core Runtime",
    type: "function",
    snippet:
      "Factory function to initialize a strongly typed Agent instance with tools, providers, memory, and guardrails.",
  },
  {
    name: "Agent",
    category: "Core Runtime",
    type: "class",
    snippet:
      "Primary execution engine class managing conversation loops, event emission, tool dispatching, and self-healing.",
  },
  {
    name: "defineTool",
    category: "Tools & Security",
    type: "function",
    snippet:
      "Declarative helper for defining strongly typed tools with Zod schemas, risk levels, and approval predicates.",
  },
  {
    name: "OpenAICompatProvider",
    category: "Providers",
    type: "class",
    snippet:
      "Universal provider strategy supporting OpenAI, Ollama, DeepSeek, vLLM, Groq, OpenRouter, and Azure endpoints.",
  },
  {
    name: "ShortTermMemory",
    category: "Memory",
    type: "class",
    snippet: "Sliding window in-memory conversation history buffer.",
  },
  {
    name: "LongTermMemory",
    category: "Memory",
    type: "class",
    snippet: "Persistent key-value memory store supporting SQLite, Redis, and Postgres backends.",
  },
  {
    name: "VectorMemoryBackend",
    category: "Memory",
    type: "class",
    snippet: "Semantic vector similarity memory store for RAG and long-term context recall.",
  },
  {
    name: "Mem0VectorStoreAdapter",
    category: "Memory",
    type: "class",
    snippet: "Mem0.ai REST API long-term vector and user entity memory integration.",
  },
  {
    name: "EventBus",
    category: "Events",
    type: "class",
    snippet:
      "Decoupled event emitter driving event-sourced state logging, telemetry, and time-travel replay.",
  },
  {
    name: "SubAgentFleet",
    category: "Fleet",
    type: "class",
    snippet: "Supervisor-driven fleet orchestrator delegating tasks to worker subagents.",
  },
  {
    name: "SwarmHandoff",
    category: "Fleet",
    type: "class",
    snippet: "Dynamic peer-to-peer agent delegation matrix.",
  },
  {
    name: "SecurityGuardrail",
    category: "Security",
    type: "class",
    snippet:
      "Runtime security filter inspecting prompt injections, malicious code, and PII redactor.",
  },
  {
    name: "TelemetryManager",
    category: "Telemetry",
    type: "class",
    snippet:
      "OpenTelemetry compatible exporter for agent spans, tool traces, and token usage metrics.",
  },
  {
    name: "MCPServerExporter",
    category: "MCP Integration",
    type: "class",
    snippet: "Exports Nexmon tools and agents over Model Context Protocol (stdio / SSE).",
  },
];

// --- UI Navigation Logic ---
document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  setupPlayground();
  setupExamples();
  setupSearch();
  setupCopyButtons();
});

function setupNavigation() {
  const navItems = document.querySelectorAll(".nav-item");
  const sidebarLinks = document.querySelectorAll(".sidebar-link");
  const sections = document.querySelectorAll(".section");
  const filterBtns = document.querySelectorAll("#moduleFilterBar .filter-btn");
  const moduleSections = document.querySelectorAll(".module-section");

  function filterModules(filterId) {
    filterBtns.forEach((btn) => {
      if (btn.getAttribute("data-filter") === filterId) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    moduleSections.forEach((sec) => {
      if (filterId === "all" || sec.id === filterId) {
        sec.style.display = "block";
      } else {
        sec.style.display = "none";
      }
    });
  }

  function activateTab(tabId, targetModule = null, targetExampleId = null, updateHash = true) {
    sections.forEach((sec) => sec.classList.remove("active"));
    navItems.forEach((item) => item.classList.remove("active"));
    sidebarLinks.forEach((link) => link.classList.remove("active"));

    const targetSection = document.getElementById(tabId) || document.getElementById("about");
    if (targetSection) targetSection.classList.add("active");

    navItems.forEach((item) => {
      if (item.getAttribute("data-tab") === tabId) item.classList.add("active");
    });

    if (targetModule) {
      filterModules(targetModule);
      sidebarLinks.forEach((link) => {
        if (link.getAttribute("data-module") === targetModule) link.classList.add("active");
      });
      if (updateHash) {
        history.replaceState(null, "", `#${targetModule}`);
      }
      setTimeout(() => {
        const modEl = document.getElementById(targetModule);
        if (modEl) {
          const yOffset = -80;
          const y = modEl.getBoundingClientRect().top + window.pageYOffset + yOffset;
          window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        }
      }, 50);
    } else if (targetExampleId) {
      sidebarLinks.forEach((link) => {
        if (link.getAttribute("data-tab") === "examples") link.classList.add("active");
      });
      if (updateHash) {
        history.replaceState(null, "", `#example-${targetExampleId}`);
      }
      setTimeout(() => {
        if (window.selectExampleById) {
          window.selectExampleById(targetExampleId, false);
        }
        if (targetSection) {
          const yOffset = -80;
          const y = targetSection.getBoundingClientRect().top + window.pageYOffset + yOffset;
          window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        }
      }, 50);
    } else {
      filterModules("all");
      sidebarLinks.forEach((link) => {
        if (link.getAttribute("data-tab") === tabId && !link.hasAttribute("data-module")) {
          link.classList.add("active");
        }
      });
      if (updateHash) {
        history.replaceState(null, "", `#${tabId}`);
      }
      setTimeout(() => {
        if (targetSection && tabId !== "about") {
          const yOffset = -80;
          const y = targetSection.getBoundingClientRect().top + window.pageYOffset + yOffset;
          window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }, 50);
    }
  }

  navItems.forEach((item) => {
    item.addEventListener("click", () => {
      const tabId = item.getAttribute("data-tab");
      activateTab(tabId, null, null, true);
    });
  });

  sidebarLinks.forEach((link) => {
    link.addEventListener("click", () => {
      const tabId = link.getAttribute("data-tab");
      const targetModule = link.getAttribute("data-module");
      activateTab(tabId, targetModule, null, true);
    });
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const filterId = btn.getAttribute("data-filter");
      if (filterId === "all") {
        activateTab("api", null, null, true);
      } else {
        activateTab("api", filterId, null, true);
      }
    });
  });

  document.querySelectorAll(".example-jump-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const exampleId = btn.getAttribute("data-example");
      activateTab("examples", null, exampleId, true);
    });
  });

  function syncRouteFromHash() {
    const rawHash = window.location.hash.substring(1);
    if (!rawHash) {
      activateTab("about", null, null, false);
      return;
    }

    if (rawHash.startsWith("mod-")) {
      activateTab("api", rawHash, null, false);
    } else if (rawHash.startsWith("example-")) {
      const exampleId = rawHash.replace("example-", "");
      activateTab("examples", null, exampleId, false);
    } else {
      const validTabs = ["about", "cli-wizard", "api", "examples", "quickstart", "playground"];
      if (validTabs.includes(rawHash)) {
        activateTab(rawHash, null, null, false);
      } else {
        activateTab("about", null, null, false);
      }
    }
  }

  window.addEventListener("hashchange", syncRouteFromHash);
  syncRouteFromHash();
}

// --- Global Example Selector ---
window.selectExampleById = function (exampleId, updateHash = true) {
  const exampleListEl = document.getElementById("exampleList");
  const codeViewerEl = document.getElementById("exampleCodeViewer");
  const titleEl = document.getElementById("exampleTitle");
  const descEl = document.getElementById("exampleDesc");

  if (!exampleListEl || !codeViewerEl) return;

  const ex = EXAMPLES.find(
    (item) => item.id === exampleId || item.id.startsWith(exampleId)
  );
  if (!ex) return;

  const items = document.querySelectorAll(".example-item");
  items.forEach((item) => {
    if (item.getAttribute("data-id") === ex.id) {
      item.classList.add("active");
      item.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else {
      item.classList.remove("active");
    }
  });

  titleEl.textContent = ex.title;
  descEl.textContent = ex.desc;
  codeViewerEl.textContent = ex.code;

  if (updateHash) {
    history.replaceState(null, "", `#example-${ex.id}`);
  }
};

// --- Interactive Agent Simulator Playground ---
function setupPlayground() {
  const runBtn = document.getElementById("btnRunSimulator");
  const logContainer = document.getElementById("eventLogStream");
  const approvalBox = document.getElementById("approvalBox");
  const btnApprove = document.getElementById("btnApprove");
  const btnDeny = document.getElementById("btnDeny");

  if (!runBtn) return;

  runBtn.addEventListener("click", async () => {
    const agentName = document.getElementById("simAgentName")?.value || "DemoAgent";
    const provider = document.getElementById("simProvider")?.value || "OpenAI";
    const isDryRun = document.getElementById("simDryRun")?.checked;
    const toolGov = document.getElementById("simToolGov")?.checked;
    const memory = document.getElementById("simMemory")?.checked;
    const promptText =
      document.getElementById("simPrompt")?.value || "Inspect system files and clear temp data";

    logContainer.innerHTML = "";
    approvalBox.classList.remove("active");

    addLogEvent("agent:start", `Initializing ${agentName} [Provider: ${provider} | dryRun: ${!!isDryRun}]`, "type");
    await sleep(400);

    if (isDryRun) {
      addLogEvent("agent:dry_run", "[SIMULATION] Dry-Run Simulation Mode Active (dryRun: true). Side-effects disabled.", "approval");
      await sleep(350);
    }

    if (memory) {
      addLogEvent("memory:recall", "Recalled shortTerm & longTerm memory facts context", "memory");
      await sleep(350);
    }

    addLogEvent("llm:request", `Sending query: "${promptText}"`, "type");
    await sleep(600);

    if (isDryRun) {
      addLogEvent("tool:call", "Tool executeShellCommand intercepted in simulation (Risk: HIGH)", "tool_call");
      await sleep(450);
      addLogEvent("tool:simulated", "Dry-Run Mock Execution -> { success: true, simulated: true, durationMs: 42 }", "tool_call");
      await sleep(400);
      addLogEvent("agent:complete", `Dry-run run finished cleanly with 0 side-effects! Output: "${promptText} processed."`, "success");
      return;
    }

    if (
      toolGov &&
      (promptText.includes("clear") || promptText.includes("delete") || promptText.includes("temp"))
    ) {
      addLogEvent("tool:call", "Tool executeShellCommand requested (Risk: HIGH)", "tool_call");
      await sleep(400);
      addLogEvent(
        "tool:approval_requested",
        "HITL Approval required for tool: executeShellCommand",
        "approval",
      );

      approvalBox.classList.add("active");

      btnApprove.onclick = async () => {
        approvalBox.classList.remove("active");
        addLogEvent(
          "tool:approval_granted",
          "Human Granted Approval for executeShellCommand",
          "success",
        );
        await sleep(500);
        addLogEvent(
          "tool:execute",
          "Result: Temp directory cleaned successfully (0 bytes reclaimed)",
          "tool_call",
        );
        await sleep(400);
        addLogEvent("agent:complete", `Agent finished run. Task completed cleanly!`, "success");
      };

      btnDeny.onclick = () => {
        approvalBox.classList.remove("active");
        addLogEvent(
          "tool:approval_denied",
          "Human Denied Approval. Triggering agent self-correction.",
          "approval",
        );
        addLogEvent("agent:complete", "Agent aborted high-risk operation safely.", "type");
      };
    } else {
      addLogEvent("tool:call", "Tool calculateRequested (Risk: LOW)", "tool_call");
      await sleep(400);
      addLogEvent("agent:complete", `Response: "${promptText} processed successfully."`, "success");
    }
  });

  function addLogEvent(type, text, cssClass) {
    const div = document.createElement("div");
    div.className = `event-item ${cssClass}`;
    const time = new Date().toLocaleTimeString();
    div.innerHTML = `
      <div class="event-header">
        <span class="event-type">${type}</span>
        <span>${time}</span>
      </div>
      <div>${text}</div>
    `;
    logContainer.appendChild(div);
    logContainer.scrollTop = logContainer.scrollHeight;
  }

  function sleep(ms) {
    return new Promise((res) => setTimeout(res, ms));
  }
}

// --- Examples Showcase ---
function setupExamples() {
  const exampleListEl = document.getElementById("exampleList");
  const codeViewerEl = document.getElementById("exampleCodeViewer");
  const titleEl = document.getElementById("exampleTitle");
  const descEl = document.getElementById("exampleDesc");

  if (!exampleListEl || !codeViewerEl) return;

  EXAMPLES.forEach((ex, idx) => {
    const li = document.createElement("li");
    li.className = `example-item ${idx === 0 ? "active" : ""}`;
    li.textContent = ex.title;
    li.addEventListener("click", () => {
      document.querySelectorAll(".example-item").forEach((i) => i.classList.remove("active"));
      li.classList.add("active");
      titleEl.textContent = ex.title;
      descEl.textContent = ex.desc;
      codeViewerEl.textContent = ex.code;
    });
    exampleListEl.appendChild(li);
  });

  // Load first item
  if (EXAMPLES.length > 0) {
    titleEl.textContent = EXAMPLES[0].title;
    descEl.textContent = EXAMPLES[0].desc;
    codeViewerEl.textContent = EXAMPLES[0].code;
  }
}

// --- Search Modal (Ctrl+K) ---
function setupSearch() {
  const trigger = document.getElementById("searchTrigger");
  const modal = document.getElementById("searchModal");
  const input = document.getElementById("searchInput");
  const resultsContainer = document.getElementById("searchResults");

  if (!modal || !input) return;

  function openSearch() {
    modal.classList.add("active");
    input.value = "";
    input.focus();
    renderResults("");
  }

  function closeSearch() {
    modal.classList.remove("active");
  }

  if (trigger) trigger.addEventListener("click", openSearch);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      modal.classList.contains("active") ? closeSearch() : openSearch();
    }
    if (e.key === "Escape" && modal.classList.contains("active")) {
      closeSearch();
    }
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeSearch();
  });

  input.addEventListener("input", (e) => {
    renderResults(e.target.value.toLowerCase().trim());
  });

  function renderResults(query) {
    resultsContainer.innerHTML = "";
    const filtered = API_REFS.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.snippet.toLowerCase().includes(query),
    );

    if (filtered.length === 0) {
      resultsContainer.innerHTML = `<div style="padding: 16px; color: var(--text-dim); text-align: center;">No matching API components found.</div>`;
      return;
    }

    filtered.forEach((item) => {
      const div = document.createElement("div");
      div.className = "search-result-item";
      div.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span class="result-title">${item.name}</span>
          <span class="sidebar-badge">${item.category}</span>
        </div>
        <div class="result-snippet">${item.snippet}</div>
      `;
      div.addEventListener("click", () => {
        closeSearch();
        const apiTab = document.querySelector('[data-tab="api"]');
        if (apiTab) apiTab.click();
      });
      resultsContainer.appendChild(div);
    });
  }
}

// --- Copy Buttons ---
function setupCopyButtons() {
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      let text = "";
      if (targetId) {
        const el = document.getElementById(targetId);
        text = el ? el.textContent : "";
      } else {
        text = btn.parentElement.innerText.replace("Copy", "").trim();
      }

      navigator.clipboard.writeText(text).then(() => {
        const origText = btn.innerHTML;
        btn.innerHTML = "✓ Copied!";
        setTimeout(() => {
          btn.innerHTML = origText;
        }, 2000);
      });
    });
  });
}

// --- CLI Runner Terminal Simulator ---
let currentCliSimMode = "web-studio";
let cliSimTimer = null;

const CLI_SIM_PRESETS = {
  "web-studio": [
    { text: "$ npx nexmon", delay: 200, prompt: true },
    { text: "", delay: 100 },
    { text: "  _  _ _____  ____  ___  ___  _  _ ", delay: 50, class: "cli-accent" },
    { text: " | \\| |  ___|\\ \\/ / |  \\/  | || |", delay: 50, class: "cli-accent" },
    { text: " | .` | |___  >  <  | .  . | \\| |", delay: 50, class: "cli-accent" },
    { text: " |_|\\_|_____|/_/\\_\\ |_|\\/|_|_.  |", delay: 50, class: "cli-accent" },
    { text: "                            |_/  ", delay: 50, class: "cli-accent" },
    { text: "", delay: 100 },
    { text: "Nexmon Web Agent Project Studio v1.0.15", delay: 200, class: "cli-accent" },
    { text: "[OK] Initializing HTTP API Server on port 3000...", delay: 250, class: "cli-success" },
    {
      text: "[OK] Express router ready for preview & scaffolding endpoints",
      delay: 200,
      class: "cli-success",
    },
    {
      text: "[OK] Design System loaded (Manrope typography)",
      delay: 200,
      class: "cli-cyan",
    },
    { text: "", delay: 150 },
    { text: "Web Studio active at: http://localhost:3000", delay: 300, class: "cli-accent" },
    {
      text: "   Tip: Open http://localhost:3000 in your browser to start building.",
      delay: 200,
      class: "cli-muted",
    },
    { text: "   Press Ctrl+C to stop server.", delay: 200, class: "cli-muted" },
  ],
  "cli-wizard": [
    { text: "$ npx nexmon create my-nexmon-agent", delay: 200, prompt: true },
    { text: "", delay: 100 },
    { text: "? Project Name: my-nexmon-agent", delay: 250, class: "cli-cyan" },
    { text: "? Select Package Manager: npm", delay: 250, class: "cli-cyan" },
    { text: "? Select LLM Provider: OpenAI (gpt-4o)", delay: 250, class: "cli-cyan" },
    {
      text: "? Select Tiered Memory Store: Mem0.ai Vector Store (REST API)",
      delay: 250,
      class: "cli-cyan",
    },
    {
      text: "? Select Standard Tools: httpFetch, filesystem, pdfRAG",
      delay: 250,
      class: "cli-cyan",
    },
    { text: "? Include OpenTelemetry Tracing? Yes", delay: 200, class: "cli-cyan" },
    { text: "", delay: 200 },
    { text: "Scaffolding project files in ./my-nexmon-agent...", delay: 200, class: "cli-muted" },
    { text: "  [OK] Created src/agent/agent.ts", delay: 150, class: "cli-success" },
    { text: "  [OK] Created src/index.ts", delay: 150, class: "cli-success" },
    { text: "  [OK] Created .env", delay: 150, class: "cli-success" },
    { text: "  [OK] Created package.json & tsconfig.json", delay: 150, class: "cli-success" },
    { text: "", delay: 150 },
    { text: "[DONE] Project scaffolded successfully in 18ms!", delay: 250, class: "cli-accent" },
    { text: "Next steps:", delay: 150, class: "cli-muted" },
    { text: "  cd my-nexmon-agent", delay: 100, class: "cli-cyan" },
    { text: "  npm install", delay: 100, class: "cli-cyan" },
    { text: "  npm run dev", delay: 100, class: "cli-cyan" },
  ],
  "cli-flags": [
    {
      text: "$ npx nexmon create my-agent --provider=deepseek --memory=mem0 --pm=bun",
      delay: 200,
      prompt: true,
    },
    { text: "", delay: 100 },
    { text: "Non-interactive CLI flag mode detected:", delay: 150, class: "cli-accent" },
    { text: "  Target Directory: ./my-agent", delay: 100, class: "cli-muted" },
    {
      text: "  Provider Strategy: DeepSeek V3 / R1 (Custom BaseURL)",
      delay: 100,
      class: "cli-muted",
    },
    { text: "  Memory Store Engine: Mem0.ai Cloud API", delay: 100, class: "cli-muted" },
    { text: "  Package Manager: bun", delay: 100, class: "cli-muted" },
    { text: "", delay: 150 },
    { text: "[OK] Scaffolded 6 files cleanly in ./my-agent", delay: 200, class: "cli-success" },
    { text: "✔ Direct bun environment configured", delay: 150, class: "cli-success" },
    { text: "", delay: 100 },
    { text: "✨ Ready! Run `cd my-agent && bun dev`", delay: 250, class: "cli-accent" },
  ],
};

function runCliSimulation(mode, btnEl = null) {
  currentCliSimMode = mode || "web-studio";

  if (btnEl) {
    document.querySelectorAll(".cli-tab-btn").forEach((b) => b.classList.remove("active"));
    btnEl.classList.add("active");
  }

  const container = document.getElementById("cliTerminalBody");
  if (!container) return;

  if (cliSimTimer) clearTimeout(cliSimTimer);
  container.innerHTML = "";

  const lines = CLI_SIM_PRESETS[currentCliSimMode] || CLI_SIM_PRESETS["web-studio"];
  let idx = 0;

  function step() {
    if (idx >= lines.length) {
      const cursorLine = document.createElement("div");
      cursorLine.innerHTML = `<span class="cli-prompt-symbol">$</span><span class="cli-blinking-cursor"></span>`;
      container.appendChild(cursorLine);
      container.scrollTop = container.scrollHeight;
      return;
    }

    const item = lines[idx];
    const lineEl = document.createElement("div");
    lineEl.style.whiteSpace = "pre";

    if (item.class) lineEl.className = item.class;
    if (item.prompt) {
      lineEl.innerHTML = `<span class="cli-prompt-symbol">$</span>` + item.text.replace("$ ", "");
    } else {
      lineEl.textContent = item.text;
    }

    container.appendChild(lineEl);
    container.scrollTop = container.scrollHeight;

    idx++;
    cliSimTimer = setTimeout(step, item.delay || 150);
  }

  step();
}

function replayCurrentCliSim() {
  runCliSimulation(currentCliSimMode);
}

// Auto-start simulation when cli-studio tab is active or loaded
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    if (document.getElementById("cliTerminalBody")) {
      runCliSimulation("web-studio");
    }
  }, 300);
});
