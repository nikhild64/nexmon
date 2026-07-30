/**
 * Nexmon Project Code & File Scaffolding Generator Engine
 */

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
}

export interface ProjectOptions {
  projectName: string;
  description?: string;
  packageManager: "npm" | "bun" | "pnpm";
  outputDir: string;
  provider: {
    baseUrl: string;
    apiKey?: string;
    apiKeyEnvVar?: string;
    model: string;
  };
  modules: {
    eventSourcing: boolean;
    governance: boolean;
    governanceApprovalRisk?: "HIGH" | "CRITICAL";
    tieredMemory: boolean;
    memoryBackend?: "InMemory" | "SQLite" | "PostgreSQL";
    mcpFleet: boolean;
    maxSubagents?: number;
    telemetry: boolean;
    telemetryServiceName?: string;
  };
  customTools?: CustomToolConfig[];
  mcpServers?: MCPServerConfig[];
}

export interface GeneratedFile {
  path: string;
  content: string;
}

export function generateProjectFiles(options: ProjectOptions): GeneratedFile[] {
  const {
    projectName,
    description = "AI Agent built with Nexmon SDK",
    packageManager,
    provider,
    modules,
    customTools = [],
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
      nexmon: "^1.0.0",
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
      lib: ["ES2022"],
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
  const envContent = `# Nexmon SDK Configuration
NEXMON_BASE_URL=${provider.baseUrl || "https://api.openai.com/v1"}
NEXMON_API_KEY=${apiKeyVal}
NEXMON_MODEL=${provider.model || "gpt-4o"}
`;
  files.push({ path: ".env", content: envContent });
  files.push({ path: ".env.example", content: envContent });

  // 5. README.md
  const readmeContent = `# ${projectName}

${description}

Powered by [Nexmon SDK](https://github.com/nexmon/nexmon).

## Quickstart

1. **Install Dependencies**:
   \`\`\`bash
   ${packageManager === "npm" ? "npm install" : packageManager === "bun" ? "bun install" : "pnpm install"}
   \`\`\`

2. **Configure Environment**:
   Copy \`.env.example\` to \`.env\` and add your API keys:
   \`\`\`bash
   cp .env.example .env
   \`\`\`

3. **Run Dev Server**:
   \`\`\`bash
   ${packageManager === "npm" ? "npm run dev" : packageManager === "bun" ? "bun run dev" : "pnpm dev"}
   \`\`\`
`;
  files.push({ path: "README.md", content: readmeContent });

  // 6. src/index.ts
  const indexTsContent = generateIndexTs(options);
  files.push({ path: "src/index.ts", content: indexTsContent });

  return files;
}

function generateIndexTs(options: ProjectOptions): string {
  const { provider, modules, customTools = [], mcpServers = [] } = options;

  const imports: string[] = ["createAgent", "z"];
  if (modules.governance) {
    imports.push("defineToolWithRisk");
  }
  if (modules.tieredMemory) {
    imports.push("InMemoryVectorStore");
  }
  if (modules.mcpFleet || mcpServers.length > 0) {
    imports.push("MCPClientManager", "MCPClient", "StdioMCPTransport", "SSEMCPTransport", "getToolsFromMCPClient");
  }
  if (modules.telemetry) {
    imports.push("TelemetryLogger");
  }

  let code = `import { ${imports.join(", ")} } from "nexmon";\n\n`;

  // Custom tools block
  if (customTools.length > 0) {
    code += `// Custom Agent Tools\n`;
    for (const tool of customTools) {
      const sanitizedFnName = tool.name.replace(/[^a-zA-Z0-9_]/g, "_");
      if (modules.governance) {
        code += `const ${sanitizedFnName}Tool = defineToolWithRisk({\n`;
        code += `  name: "${tool.name}",\n`;
        code += `  description: "${tool.description}",\n`;
        code += `  riskLevel: "${tool.riskLevel || "LOW"}",\n`;
        code += `  schema: z.object({\n    query: z.string().describe("Input parameters")\n  }),\n`;
        code += `  async execute({ query }) {\n`;
        code += `    return { success: true, result: \`Executed ${tool.name} with query: \${query}\` };\n`;
        code += `  }\n});\n\n`;
      } else {
        code += `const ${sanitizedFnName}Tool = {\n`;
        code += `  name: "${tool.name}",\n`;
        code += `  description: "${tool.description}",\n`;
        code += `  schema: z.object({\n    query: z.string().describe("Input parameters")\n  }),\n`;
        code += `  async execute({ query }: { query: string }) {\n`;
        code += `    return { success: true, result: \`Executed ${tool.name} with query: \${query}\` };\n`;
        code += `  }\n};\n\n`;
      }
    }
  } else {
    // Default example tool
    if (modules.governance) {
      code += `const weatherTool = defineToolWithRisk({\n`;
      code += `  name: "get_weather",\n`;
      code += `  description: "Get current weather for a city",\n`;
      code += `  riskLevel: "LOW",\n`;
      code += `  schema: z.object({\n    city: z.string().describe("City name")\n  }),\n`;
      code += `  async execute({ city }) {\n`;
      code += `    return { city, temperature: "22°C", condition: "Sunny" };\n`;
      code += `  }\n});\n\n`;
    } else {
      code += `const weatherTool = {\n`;
      code += `  name: "get_weather",\n`;
      code += `  description: "Get current weather for a city",\n`;
      code += `  schema: z.object({\n    city: z.string().describe("City name")\n  }),\n`;
      code += `  async execute({ city }: { city: string }) {\n`;
      code += `    return { city, temperature: "22°C", condition: "Sunny" };\n`;
      code += `  }\n};\n\n`;
    }
  }

  // Main execution block
  code += `async function main() {\n`;
  code += `  console.log("🚀 Initializing Nexmon AI Agent...");\n\n`;

  // Memory setup if selected
  if (modules.tieredMemory) {
    code += `  // Initialize Memory Store\n`;
    if (modules.memoryBackend === "SQLite") {
      code += `  // SQLite Vector Adapter (Plug in better-sqlite3 adapter or fallback to built-in InMemoryVectorStore)\n`;
      code += `  const memory = new InMemoryVectorStore();\n\n`;
    } else if (modules.memoryBackend === "PostgreSQL") {
      code += `  // PostgreSQL / pgvector Adapter (Plug in pgvector adapter or fallback to built-in InMemoryVectorStore)\n`;
      code += `  const memory = new InMemoryVectorStore();\n\n`;
    } else {
      code += `  const memory = new InMemoryVectorStore();\n\n`;
    }
  }

  // MCP setup & Configured Servers
  const mcpToolsVarNames: string[] = [];
  if (mcpServers.length > 0) {
    code += `  // Connect to Configured MCP Servers & Import Tools\n`;
    code += `  const mcpToolsList = [];\n`;
    mcpServers.forEach((srv, idx) => {
      const srvVar = `mcpClient_${idx + 1}`;
      const transportVar = `transport_${idx + 1}`;
      if (srv.transport === "sse") {
        code += `  const ${transportVar} = new SSEMCPTransport({ url: "${srv.url || "http://localhost:8080/mcp"}" });\n`;
      } else {
        const cmd = srv.command || "npx";
        const argsJson = JSON.stringify(srv.args || []);
        code += `  const ${transportVar} = new StdioMCPTransport({ command: "${cmd}", args: ${argsJson} });\n`;
      }
      code += `  const ${srvVar} = new MCPClient(${transportVar}, { name: "${srv.name || "mcp-server-" + (idx + 1)}" });\n`;
      code += `  try {\n`;
      code += `    await ${srvVar}.connect();\n`;
      code += `    const tools_${idx + 1} = await getToolsFromMCPClient(${srvVar});\n`;
      code += `    mcpToolsList.push(...tools_${idx + 1});\n`;
      code += `    console.log(\`✅ Connected to MCP Server '${srv.name || "server-" + (idx + 1)}' (\${tools_${idx + 1}.length} tools registered)\`);\n`;
      code += `  } catch (err) {\n`;
      code += `    console.warn(\`⚠️ Could not connect to MCP Server '${srv.name || "server-" + (idx + 1)}':\`, (err as Error).message);\n`;
      code += `  }\n\n`;
    });
  } else if (modules.mcpFleet) {
    code += `  // Initialize MCP Fleet Manager\n`;
    code += `  const mcpManager = new MCPClientManager();\n\n`;
  }

  // Telemetry setup if selected
  if (modules.telemetry) {
    code += `  // Enable Telemetry & Cost Tracking\n`;
    code += `  const telemetry = new TelemetryLogger({\n    serviceName: "${options.projectName}",\n  });\n\n`;
  }

  // Create Agent
  code += `  const agent = createAgent({\n`;
  code += `    name: "${options.projectName}",\n`;
  code += `    provider: {\n`;
  code += `      baseUrl: process.env.NEXMON_BASE_URL || "${provider.baseUrl || "https://api.openai.com/v1"}",\n`;
  code += `      apiKey: process.env.NEXMON_API_KEY || "",\n`;
  code += `      model: process.env.NEXMON_MODEL || "${provider.model || "gpt-4o"}",\n`;
  code += `    },\n`;

  const nativeToolNames = customTools.length > 0
    ? customTools.map((t) => `${t.name.replace(/[^a-zA-Z0-9_]/g, "_")}Tool`)
    : ["weatherTool"];

  if (mcpServers.length > 0) {
    code += `    tools: [...[${nativeToolNames.join(", ")}], ...mcpToolsList],\n`;
  } else {
    code += `    tools: [${nativeToolNames.join(", ")}],\n`;
  }

  if (modules.governance) {
    code += `    requiresApproval: async (context) => {\n`;
    code += `      if (context.tool.riskLevel === "HIGH" || context.tool.riskLevel === "CRITICAL") {\n`;
    code += `        console.log(\`⚠️ Tool \${context.tool.name} requires human approval!\`);\n`;
    code += `        return true;\n`;
    code += `      }\n`;
    code += `      return false;\n`;
    code += `    },\n`;
  }

  code += `  });\n\n`;

  code += `  console.log("Agent ready. Executing test task...");\n`;
  code += `  const result = await agent.run("Check the weather in Tokyo.");\n`;
  code += `  console.log("Agent Response:", result.output);\n`;

  if (modules.eventSourcing) {
    code += `  console.log("Audit Execution Events:", agent.getEvents ? agent.getEvents() : "Event sourcing enabled");\n`;
  }

  code += `}\n\n`;

  code += `main().catch((err) => {\n`;
  code += `  console.error("Fatal Agent Error:", err);\n`;
  code += `  process.exit(1);\n`;
  code += `});\n`;

  return code;
}
