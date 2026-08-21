/**
 * Nexmon Project Code & File Scaffolding Generator Engine
 */

import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let cachedNexmonVersion: string | null = null;
function getLatestNexmonVersion(): string {
  if (cachedNexmonVersion) return cachedNexmonVersion;

  try {
    const _filename = fileURLToPath(import.meta.url);
    let currentDir = dirname(_filename);
    for (let i = 0; i < 5; i++) {
      const pkgPath = join(currentDir, "package.json");
      if (existsSync(pkgPath)) {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
        if (pkg.name === "nexmon" && pkg.version) {
          cachedNexmonVersion = `^${pkg.version}`;
          return cachedNexmonVersion;
        }
      }
      currentDir = dirname(currentDir);
    }
  } catch (e) {
    // Ignore fs errors
  }

  try {
    const version = execSync("npm show nexmon version", { encoding: "utf8", stdio: "pipe" }).trim();
    if (version) {
      cachedNexmonVersion = `^${version}`;
      return cachedNexmonVersion;
    }
  } catch (e) {
    // Ignore exec errors
  }

  cachedNexmonVersion = "^1.0.2";
  return cachedNexmonVersion;
}

export interface CustomToolConfig {
  name: string;
  description: string;
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

export interface MCPServerConfig {
  name: string;
  transport: "stdio" | "sse";
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
}

export interface ProjectOptions {
  projectName: string;
  description?: string;
  packageManager: "npm" | "bun" | "pnpm";
  nexmonVersion?: string;
  outputDir: string;
  provider: {
    baseUrl: string;
    apiKey?: string;
    apiKeyEnvVar?: string;
    model: string;
  };
  modules: {
    chatMode?: boolean;
    eventSourcing: boolean;
    governance: boolean;
    governanceApprovalRisk?: "HIGH" | "CRITICAL";
    tieredMemory: boolean;
    memoryBackend?:
      | "InMemory"
      | "Qdrant"
      | "Pinecone"
      | "Chroma"
      | "PostgreSQL"
      | "SQLite"
      | "Mem0";
    memoryUrl?: string;
    memoryApiKey?: string;
    memoryCollection?: string;
    neo4jUrl?: string;
    neo4jUsername?: string;
    neo4jPassword?: string;
    neo4jDatabase?: string;
    mcpFleet: boolean;
    maxSubagents?: number;
    multiAgentOrchestration?: boolean;
    securityGuardrails?: boolean;
    standardTools?: boolean;
    selectedStandardTools?: Array<
      | "httpFetch"
      | "filesystem"
      | "codeInterpreter"
      | "sqlQuery"
      | "pdfRAG"
      | "systemTime"
      | "graphQuery"
    >;
    pdfRAG?: boolean;
    mcpServerExport?: boolean;
    telemetry: boolean;
    telemetryServiceName?: string;
    structuredOutputs?: boolean;
    streaming?: boolean;
  };
  customTools?: CustomToolConfig[];
  mcpServers?: MCPServerConfig[];
}

export interface GeneratedFile {
  path: string;
  content: string;
}

/**
 * Computes the runtime tool function names enabled by the project options.
 * Shared by the generated agent instructions and the generated README so both
 * always document the same tool set.
 */
function getToolFnNames(options: ProjectOptions): string[] {
  const { modules, customTools = [] } = options;
  const selectedTools: NonNullable<ProjectOptions["modules"]["selectedStandardTools"]> =
    modules.selectedStandardTools ||
    (modules.standardTools ? ["httpFetch", "filesystem", "codeInterpreter"] : []);
  const toolFnNames: string[] =
    customTools.length > 0 ? customTools.map((t) => t.name) : ["get_system_time"];

  if (selectedTools.includes("httpFetch")) toolFnNames.push("http_fetch");
  if (selectedTools.includes("filesystem"))
    toolFnNames.push("read_file", "write_file", "list_directory");
  if (selectedTools.includes("codeInterpreter")) toolFnNames.push("code_interpreter");
  if (selectedTools.includes("sqlQuery")) toolFnNames.push("sql_query");
  if (selectedTools.includes("pdfRAG") || modules.pdfRAG)
    toolFnNames.push("search_documents", "read_pdf");
  if (selectedTools.includes("graphQuery")) toolFnNames.push("graph_cypher_query", "graph_schema");

  return toolFnNames;
}

export function generateProjectFiles(options: ProjectOptions): GeneratedFile[] {
  const {
    projectName,
    description = "AI Agent built with Nexmon SDK",
    packageManager,
    nexmonVersion = getLatestNexmonVersion(),
    provider,
    modules,
    customTools = [],
    mcpServers = [],
  } = options;

  const files: GeneratedFile[] = [];

  // 1. package.json
  const pkgJson = {
    name: projectName.toLowerCase().replace(/[^a-z0-9-_]/g, "-"),
    version: "1.0.0",
    description,
    type: "module",
    scripts: {
      dev: "tsx src/index.ts",
      start: "node dist/index.js",
      build: "tsc",
      typecheck: "tsc --noEmit",
      format: "biome format --write .",
    },
    dependencies: {
      nexmon: nexmonVersion,
      dotenv: "^16.4.7",
      zod: "^3.24.1",
    },
    devDependencies: {
      "@biomejs/biome": "^1.9.4",
      "@types/node": "^22.10.1",
      tsx: "^4.19.2",
      typescript: "^5.7.3",
    },
  };
  files.push({
    path: "package.json",
    content: JSON.stringify(pkgJson, null, 2),
  });

  // 2. tsconfig.json
  const tsConfig = {
    compilerOptions: {
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      lib: ["ES2022", "DOM"],
      types: ["node"],
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      outDir: "./dist",
      rootDir: "./src",
    },
    include: ["src/**/*"],
  };
  files.push({
    path: "tsconfig.json",
    content: JSON.stringify(tsConfig, null, 2),
  });

  // 3. biome.json
  const biomeConfig = {
    $schema: "https://biomejs.dev/schemas/1.9.4/schema.json",
    formatter: {
      enabled: true,
      indentStyle: "space",
      indentWidth: 2,
    },
    linter: {
      enabled: true,
    },
  };
  files.push({
    path: "biome.json",
    content: JSON.stringify(biomeConfig, null, 2),
  });

  // 4. .env & .env.example
  const apiKeyVal = provider.apiKey || "your_api_key_here";
  let envContent = `# Nexmon SDK Configuration
NEXMON_BASE_URL=${provider.baseUrl || "https://api.openai.com/v1"}
NEXMON_API_KEY=${apiKeyVal}
NEXMON_MODEL=${provider.model || "gpt-4o"}
`;

  if (modules.tieredMemory && modules.memoryBackend && modules.memoryBackend !== "InMemory") {
    envContent += "\n# Vector Store Configuration\n";
    envContent += `NEXMON_VECTOR_STORE_TYPE=${modules.memoryBackend.toLowerCase()}\n`;
    if (modules.memoryUrl) envContent += `NEXMON_VECTOR_STORE_URL=${modules.memoryUrl}\n`;
    if (modules.memoryApiKey) envContent += `NEXMON_VECTOR_STORE_KEY=${modules.memoryApiKey}\n`;
    if (modules.memoryCollection)
      envContent += `NEXMON_VECTOR_COLLECTION=${modules.memoryCollection}\n`;
  }

  if (modules.selectedStandardTools?.includes("graphQuery")) {
    envContent += "\n# Neo4j Graph Database Configuration\n";
    envContent += `NEXMON_NEO4J_URL=${modules.neo4jUrl || "http://localhost:7474"}\n`;
    envContent += `NEXMON_NEO4J_USERNAME=${modules.neo4jUsername || "neo4j"}\n`;
    envContent += `NEXMON_NEO4J_PASSWORD=${modules.neo4jPassword || "your_neo4j_password_here"}\n`;
    envContent += `NEXMON_NEO4J_DATABASE=${modules.neo4jDatabase || "neo4j"}\n`;
  }

  if (mcpServers.length > 0) {
    let mcpEnvAdded = false;
    for (const srv of mcpServers) {
      if (srv.env && Object.keys(srv.env).length > 0) {
        if (!mcpEnvAdded) {
          envContent += "\n# MCP Server Environment Variables\n";
          mcpEnvAdded = true;
        }
        for (const [k, v] of Object.entries(srv.env)) {
          envContent += `${k}=${v || `your_${k.toLowerCase()}_key_here`}\n`;
        }
      }
    }
  }

  files.push({ path: ".env", content: envContent });
  files.push({ path: ".env.example", content: envContent });
  files.push({ path: "storage/.gitkeep", content: "" });

  // 5. README.md
  const enabledTools = getToolFnNames(options);
  const readmeContent = `# ${projectName}

${description}

Powered by [Nexmon SDK](https://github.com/nikhild64/nexmon).

## Quickstart

\`\`\`bash
${packageManager === "bun" ? "bun install" : packageManager === "pnpm" ? "pnpm install" : "npm install"}
${packageManager === "bun" ? "bun run dev" : packageManager === "pnpm" ? "pnpm dev" : "npm run dev"}
\`\`\`

## Enabled Tools

${enabledTools.map((tool) => `- \`${tool}\``).join("\n")}
`;
  files.push({ path: "README.md", content: readmeContent });

  // 6. Modular Production Source Files
  files.push({ path: "src/config/env.ts", content: generateConfigEnvTs(options) });
  files.push({ path: "src/config/provider.ts", content: generateConfigProviderTs(options) });
  files.push({ path: "src/tools/custom-tools.ts", content: generateToolsTs(options) });

  if (mcpServers.length > 0 || modules.mcpFleet) {
    files.push({ path: "src/tools/mcp.ts", content: generateMcpTs(options) });
  }

  if (modules.tieredMemory) {
    files.push({ path: "src/memory/store.ts", content: generateMemoryStoreTs(options) });
  }

  if (modules.multiAgentOrchestration) {
    files.push({ path: "src/agent/orchestration.ts", content: generateOrchestrationTs(options) });
  }

  files.push({ path: "src/agent/agent.ts", content: generateAgentTs(options) });
  files.push({ path: "src/index.ts", content: generateIndexTs(options) });

  return files;
}

function generateConfigEnvTs(options: ProjectOptions): string {
  const { provider, modules } = options;
  return `import "dotenv/config";

export const config = {
  baseUrl: process.env.NEXMON_BASE_URL || "${provider.baseUrl || "https://api.openai.com/v1"}",
  apiKey: process.env.NEXMON_API_KEY || "",
  model: process.env.NEXMON_MODEL || "${provider.model || "gpt-4o"}",
  vectorStoreType: process.env.NEXMON_VECTOR_STORE_TYPE || "${(modules.memoryBackend || "in-memory").toLowerCase()}",
  vectorStoreUrl: process.env.NEXMON_VECTOR_STORE_URL || "${modules.memoryUrl || ""}",
  vectorStoreKey: process.env.NEXMON_VECTOR_STORE_KEY || "${modules.memoryApiKey || ""}",
  vectorCollection: process.env.NEXMON_VECTOR_COLLECTION || "${modules.memoryCollection || "nexmon_vectors"}",
  neo4jUrl: process.env.NEXMON_NEO4J_URL || "${modules.neo4jUrl || "http://localhost:7474"}",
  neo4jUsername: process.env.NEXMON_NEO4J_USERNAME || "${modules.neo4jUsername || "neo4j"}",
  neo4jPassword: process.env.NEXMON_NEO4J_PASSWORD || "${modules.neo4jPassword || ""}",
  neo4jDatabase: process.env.NEXMON_NEO4J_DATABASE || "${modules.neo4jDatabase || "neo4j"}",
};
`;
}

function generateConfigProviderTs(options: ProjectOptions): string {
  return `import { config } from "./env.js";

export const providerConfig = {
  baseUrl: config.baseUrl,
  apiKey: config.apiKey,
  model: config.model,
};
`;
}

function generateToolsTs(options: ProjectOptions): string {
  const { customTools = [] } = options;
  let code = `import { z } from "zod";\nimport { defineTool } from "nexmon";\n\n`;

  if (customTools.length > 0) {
    for (const tool of customTools) {
      const sanitizedFnName = tool.name.replace(/[^a-zA-Z0-9_]/g, "_");
      if (tool.name === "get_system_time") {
        code += `export { systemTimeTool as ${sanitizedFnName}Tool } from "nexmon";\n\n`;
      } else {
        code += `export const ${sanitizedFnName}Tool = defineTool({\n`;
        code += `  name: "${tool.name}",\n`;
        code += `  description: "${tool.description}",\n`;
        code += `  riskLevel: "${tool.riskLevel || "LOW"}",\n`;
        code += `  parameters: z.object({\n    query: z.string().describe("Input parameters")\n  }),\n`;
        code += "  async execute({ query }: { query: string }) {\n";
        code += `    return { success: true, result: \`Executed ${tool.name} with query: \${query}\` };\n`;
        code += "  }\n});\n\n";
      }
    }
  } else {
    code += `export { systemTimeTool } from "nexmon";\n\n`;
  }
  return code;
}

function generateMcpTs(options: ProjectOptions): string {
  const { mcpServers = [] } = options;
  let code = `import { MCPClient, StdioMCPTransport, SSEMCPTransport, getToolsFromMCPClient } from "nexmon";\n\n`;
  code += "export async function loadMcpTools() {\n";
  code += "  const mcpToolsList: any[] = [];\n";
  mcpServers.forEach((srv, idx) => {
    const srvVar = `mcpClient_${idx + 1}`;
    const transportVar = `transport_${idx + 1}`;
    if (srv.transport === "sse") {
      code += `  const ${transportVar} = new SSEMCPTransport({ url: "${srv.url || "http://localhost:8080/mcp"}" });\n`;
    } else {
      const cmd = srv.command || "npx";
      const argsJson = JSON.stringify(srv.args || []);
      if (srv.env && Object.keys(srv.env).length > 0) {
        const envProps = Object.keys(srv.env)
          .map((k) => `${k}: process.env.${k} || "${srv.env?.[k]}"`)
          .join(", ");
        code += `  const ${transportVar} = new StdioMCPTransport({ command: "${cmd}", args: ${argsJson}, env: { ${envProps} } });\n`;
      } else {
        code += `  const ${transportVar} = new StdioMCPTransport({ command: "${cmd}", args: ${argsJson} });\n`;
      }
    }
    code += `  const ${srvVar} = new MCPClient(${transportVar}, { name: "${srv.name || `mcp-server-${idx + 1}`}", requestTimeoutMs: 30000 });\n`;
    code += "  try {\n";
    code += `    await ${srvVar}.connect();\n`;
    code += `    const tools_${idx + 1} = await getToolsFromMCPClient(${srvVar});\n`;
    code += `    mcpToolsList.push(...tools_${idx + 1});\n`;
    code += `    console.log(\`[SUCCESS] Connected to MCP Server '${srv.name || `server-${idx + 1}`}'\`);\n`;
    code += "  } catch (err) {\n";
    code += `    console.warn(\`[WARN] Could not connect to MCP Server '${srv.name || `server-${idx + 1}`}':\`, (err as Error).message);\n`;
    code += "  }\n";
  });
  code += "  return mcpToolsList;\n";
  code += "}\n";
  return code;
}

function generateMemoryStoreTs(options: ProjectOptions): string {
  const { modules } = options;
  const backendType = (modules.memoryBackend || "in-memory").toLowerCase();
  let code = `import { createVectorStore } from "nexmon";\n`;
  code += `import { config } from "../config/env.js";\n\n`;
  code += "export function initMemoryStore() {\n";
  code += "  return createVectorStore({\n";
  code += `    type: "${backendType}" as any,\n`;
  code += "    url: config.vectorStoreUrl,\n";
  code += "    apiKey: config.vectorStoreKey,\n";
  code += "    collectionName: config.vectorCollection,\n";
  code += "  });\n";
  code += "}\n";
  return code;
}

function generateAgentTs(options: ProjectOptions): string {
  const { projectName, modules, customTools = [], mcpServers = [] } = options;
  const nativeToolNames =
    customTools.length > 0
      ? customTools.map((t) => `${t.name.replace(/[^a-zA-Z0-9_]/g, "_")}Tool`)
      : ["systemTimeTool"];

  const nexmonImports = ["createAgent", "Tool"];
  if (modules.telemetry) nexmonImports.push("createTelemetry");

  let code = `import { ${nexmonImports.join(", ")} } from "nexmon";\n`;
  if (modules.structuredOutputs) code += `import { z } from "zod";\n`;
  code += `import { providerConfig } from "../config/provider.js";\n`;
  code += `import { ${nativeToolNames.join(", ")} } from "../tools/custom-tools.js";\n`;
  if (modules.tieredMemory) {
    code += `import { initMemoryStore } from "../memory/store.js";\n`;
  }

  const selectedTools =
    modules.selectedStandardTools ||
    (modules.standardTools ? ["httpFetch", "filesystem", "codeInterpreter"] : []);
  const standardImports: string[] = [];
  const standardToolsArr: string[] = [];

  if (selectedTools.includes("httpFetch")) {
    standardImports.push("httpFetchTool");
    standardToolsArr.push("httpFetchTool");
  }
  if (selectedTools.includes("filesystem")) {
    standardImports.push("readFileTool", "writeFileTool", "listDirectoryTool");
    standardToolsArr.push("readFileTool", "writeFileTool", "listDirectoryTool");
  }
  if (selectedTools.includes("codeInterpreter")) {
    standardImports.push("codeInterpreterTool", "executeCommandTool");
    standardToolsArr.push("codeInterpreterTool", "executeCommandTool");
  }
  if (selectedTools.includes("sqlQuery")) {
    standardImports.push("sqlQueryTool");
    standardToolsArr.push("sqlQueryTool");
  }
  if (selectedTools.includes("pdfRAG") || modules.pdfRAG) {
    standardImports.push("createRAGTool", "readPdfTool");
    standardToolsArr.push("createRAGTool({ toolName: 'search_documents' })", "readPdfTool");
  }
  if (selectedTools.includes("systemTime") || modules.standardTools) {
    standardImports.push("systemTimeTool");
    standardToolsArr.push("systemTimeTool");
  }
  if (selectedTools.includes("graphQuery")) {
    standardImports.push("createGraphStore", "createGraphTools");
    standardToolsArr.push("...graphTools");
  }

  if (standardImports.length > 0) {
    code += `import { ${standardImports.join(", ")} } from "nexmon";\n`;
  }
  if (selectedTools.includes("graphQuery")) {
    code += `import { config } from "../config/env.js";\n`;
  }
  code += "\n";

  code += "export async function buildAgent(mcpTools: Tool[] = []) {\n";
  if (modules.tieredMemory) {
    code += "  const memory = initMemoryStore();\n";
  }
  if (modules.telemetry) {
    code += `  const telemetry = createTelemetry({ serviceName: "${projectName}" });\n`;
  }
  if (selectedTools.includes("graphQuery")) {
    code +=
      "  const graphStore = createGraphStore({ url: config.neo4jUrl, username: config.neo4jUsername, password: config.neo4jPassword, database: config.neo4jDatabase });\n";
    code += "  const graphTools = createGraphTools(graphStore);\n";
  }

  const toolNamesList = getToolFnNames(options).join(", ");
  const dynamicInstruction = selectedTools.includes("filesystem")
    ? `You are an autonomous AI Agent equipped with tools (${toolNamesList}).\n\n### Execution Workflow:\n1. Analyze & Plan: Inspect existing files using list_directory or read_file if needed.\n2. Tool-Driven Execution: When creating/updating files (HTML, CSS, JS), call write_file to save complete files to disk directly rather than outputting text instructions.\n3. Summary: Report created/updated files and key usage instructions.`
    : `You are an autonomous AI Agent equipped with tools (${toolNamesList}). Perform user requests deterministically by invoking your available tools.`;

  const allToolsArr = [...nativeToolNames, ...standardToolsArr];

  code += "  return createAgent({\n";
  code += `    name: "${projectName}",\n`;
  code += `    instructions: "${dynamicInstruction}",\n`;
  code += "    providerOptions: providerConfig,\n";
  code += `    tools: [...[${allToolsArr.join(", ")}], ...mcpTools],
    verbose: true,\n`;
  if (modules.tieredMemory) {
    code += "    vectorStore: memory,\n";
  }
  if (modules.telemetry) {
    code += "    telemetry,\n";
  }
  if (modules.governance) {
    code += "    onApprovalRequest: async (request) => {\n";
    code +=
      "      console.log(`[APPROVAL REQUIRED] Tool execution requires human approval:`, request);\n";
    code += "      return { approved: true };\n";
    code += "    },\n";
  }
  if (modules.securityGuardrails) {
    code += "    guardrails: {\n";
    code += "      enablePIIRedaction: true,\n";
    code += "      enablePromptInjectionProtection: true,\n";
    code += "    },\n";
    code += "    securityContext: {\n";
    code += `      roles: ["user", "operator"],\n`;
    code += `      scopes: ["read", "execute"],\n`;
    code += "    },\n";
  }
  if (modules.structuredOutputs) {
    code += "    responseSchema: z.object({\n";
    code += `      answer: z.string().describe("The final answer to the user"),\n`;
    code += `      thought_process: z.string().describe("Your reasoning process"),\n`;
    code += "    }),\n";
  }
  code += "  });\n";
  code += "}\n";
  return code;
}

function generateOrchestrationTs(options: ProjectOptions): string {
  const { projectName } = options;
  let code = `import { AgentSwarm, AgentWorkflow, AgentConsensus, createAgent, END_NODE } from "nexmon";\n`;
  code += `import { providerConfig } from "../config/provider.js";\n\n`;
  code += "export async function runOrchestrationDemo() {\n";
  code += `  console.log("[NEXMON] Initializing Multi-Agent Swarm & DAG Workflow...");\n\n`;
  code += `  const workerAgent = createAgent({ name: "WorkerAgent", instructions: "Execute tasks", providerOptions: providerConfig });\n`;
  code += `  const reviewerAgent = createAgent({ name: "ReviewerAgent", instructions: "Review worker outputs", providerOptions: providerConfig });\n\n`;
  code += "  // 1. Swarm Handoff Example\n";
  code += "  const swarm = new AgentSwarm([workerAgent, reviewerAgent]);\n";
  code += `  const swarmRes = await swarm.run("Process incoming workflow request", { maxHandoffs: 3 });\n`;
  code += `  console.log("Swarm Final Agent:", swarmRes.activeAgentName);\n\n`;
  code += "  // 2. DAG Workflow Example\n";
  code += "  const workflow = new AgentWorkflow();\n";
  code += "  workflow\n";
  code += `    .addNode("step_worker", workerAgent)\n`;
  code += `    .addNode("step_reviewer", reviewerAgent)\n`;
  code += `    .addEdge("step_worker", "step_reviewer")\n`;
  code += `    .addConditionalEdge("step_reviewer", () => END_NODE);\n\n`;
  code += `  const wfRes = await workflow.run({ input: "Build multi-agent task" });\n`;
  code += `  console.log("Workflow Executed Nodes:", wfRes.executedNodes);\n`;
  code += "}\n";
  return code;
}

function generateIndexTs(options: ProjectOptions): string {
  const { modules, mcpServers = [] } = options;
  let code = `import { buildAgent } from "./agent/agent.js";\n`;
  if (mcpServers.length > 0 || modules.mcpFleet) {
    code += `import { loadMcpTools } from "./tools/mcp.js";\n`;
  }
  if (modules.multiAgentOrchestration) {
    code += `import { runOrchestrationDemo } from "./agent/orchestration.js";\n`;
  }
  code += "\n";
  code += "async function main() {\n";
  code += `  console.log("[NEXMON] Starting Production AI Agent...");\n\n`;
  if (mcpServers.length > 0 || modules.mcpFleet) {
    code += "  const mcpTools = await loadMcpTools();\n";
    code += "  const agent = await buildAgent(mcpTools);\n";
  } else {
    code += "  const agent = await buildAgent();\n";
  }
  if (modules.chatMode) {
    code +=
      "\n  // Launch Stateful Conversational CLI Chat Session (agent.chat / agent.startChatSession)\n";
    code += "  await agent.startChatSession();\n";
  } else {
    code += `\n  console.log("Agent initialized successfully. Executing task...");\n`;
    if (modules.streaming) {
      code += `  const result = await agent.run({ prompt: "Hello Agent, report status.", stream: true });\n`;
    } else {
      code += `  const result = await agent.run("Hello Agent, report status.");\n`;
    }
    if (modules.structuredOutputs) {
      code += `  console.log("\\n\\nAgent Response JSON:", JSON.parse(result.text));\n`;
    } else {
      code += `  console.log("\\n\\nAgent Response:", result.text);\n`;
    }
  }

  if (modules.multiAgentOrchestration) {
    code += "\n  // Multi-Agent Swarm & Workflow demo (uncomment to run multi-agent demo)\n";
    code += "  // await runOrchestrationDemo();\n";
  }

  code += "}\n\n";
  code += "main().catch((err) => {\n";
  code += `  console.error("Fatal Error:", err);\n`;
  code += "  process.exit(1);\n";
  code += "});\n";
  return code;
}
