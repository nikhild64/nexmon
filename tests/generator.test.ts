import assert from "node:assert";
import { test } from "node:test";
import { generateProjectFiles } from "../src/cli/generator.js";
import type { ProjectOptions } from "../src/cli/generator.js";

const baseOptions: ProjectOptions = {
  projectName: "test-project",
  description: "Test project",
  packageManager: "npm",
  outputDir: "./test-output",
  provider: {
    baseUrl: "https://api.openai.com/v1",
    apiKey: "test-key",
    model: "gpt-4o-mini",
  },
  modules: {
    eventSourcing: true,
    governance: false,
    tieredMemory: false,
    mcpFleet: false,
    telemetry: false,
  },
};

test("Generator produces valid project structure with all required files", () => {
  const files = generateProjectFiles(baseOptions);

  // Check that all required files are generated
  const paths = files.map((f) => f.path);
  assert.ok(paths.includes("package.json"), "Should generate package.json");
  assert.ok(paths.includes("tsconfig.json"), "Should generate tsconfig.json");
  assert.ok(paths.includes("biome.json"), "Should generate biome.json");
  assert.ok(paths.includes(".env"), "Should generate .env");
  assert.ok(paths.includes(".env.example"), "Should generate .env.example");
  assert.ok(paths.includes("README.md"), "Should generate README.md");
  assert.ok(paths.includes("src/config/env.ts"), "Should generate src/config/env.ts");
  assert.ok(paths.includes("src/config/provider.ts"), "Should generate src/config/provider.ts");
  assert.ok(
    paths.includes("src/tools/custom-tools.ts"),
    "Should generate src/tools/custom-tools.ts",
  );
  assert.ok(paths.includes("src/agent/agent.ts"), "Should generate src/agent/agent.ts");
  assert.ok(paths.includes("src/index.ts"), "Should generate src/index.ts");
});

test("Generator package.json has correct project name and dependencies", () => {
  const files = generateProjectFiles(baseOptions);
  const pkgFile = files.find((f) => f.path === "package.json");
  assert.ok(pkgFile, "Should have package.json");

  const pkg = JSON.parse(pkgFile!.content);
  assert.strictEqual(pkg.name, "test-project", "Package name should match");
  assert.ok(pkg.dependencies.nexmon, "Should have nexmon dependency");
  assert.ok(pkg.dependencies.zod, "Should have zod dependency");
  assert.ok(pkg.devDependencies.typescript, "Should have typescript devDependency");
});

test("Generator with streaming enabled does not produce invalid agent.events.on() code", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      streaming: true,
    },
  };

  const files = generateProjectFiles(options);
  const indexFile = files.find((f) => f.path === "src/index.ts");
  assert.ok(indexFile, "Should generate src/index.ts");

  // The generated code should NOT contain the invalid agent.events.on() call
  assert.ok(
    !indexFile!.content.includes("agent.events.on"),
    "Generated code should not contain invalid agent.events.on() call",
  );

  // The generated code should use stream: true in run options
  assert.ok(
    indexFile!.content.includes("stream: true"),
    "Generated code should pass stream: true to agent.run()",
  );
});

test("Generator with structured outputs generates responseSchema in agent config", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      structuredOutputs: true,
    },
  };

  const files = generateProjectFiles(options);
  const agentFile = files.find((f) => f.path === "src/agent/agent.ts");
  assert.ok(agentFile, "Should generate src/agent/agent.ts");

  assert.ok(
    agentFile!.content.includes("responseSchema"),
    "Agent config should include responseSchema when structuredOutputs is enabled",
  );
  assert.ok(
    agentFile!.content.includes("z.object"),
    "Agent config should use z.object for the schema",
  );
});

test("Generator with governance enabled produces approval handler", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      governance: true,
    },
  };

  const files = generateProjectFiles(options);
  const agentFile = files.find((f) => f.path === "src/agent/agent.ts");
  assert.ok(agentFile, "Should generate src/agent/agent.ts");

  assert.ok(
    agentFile!.content.includes("onApprovalRequest"),
    "Agent config should include onApprovalRequest handler when governance is enabled",
  );
});

test("Generator with tiered memory generates memory store file", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      tieredMemory: true,
      memoryBackend: "InMemory",
    },
  };

  const files = generateProjectFiles(options);
  const paths = files.map((f) => f.path);
  assert.ok(
    paths.includes("src/memory/store.ts"),
    "Should generate src/memory/store.ts when tieredMemory is enabled",
  );

  const agentFile = files.find((f) => f.path === "src/agent/agent.ts");
  assert.ok(agentFile, "Should generate src/agent/agent.ts");
  assert.ok(
    agentFile!.content.includes("vectorStore"),
    "Agent config should include vectorStore when tieredMemory is enabled",
  );
});

test("Generator with MCP servers generates MCP tools file", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      mcpFleet: true,
    },
    mcpServers: [
      {
        name: "test-server",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@test/mcp-server"],
      },
    ],
  };

  const files = generateProjectFiles(options);
  const paths = files.map((f) => f.path);
  assert.ok(
    paths.includes("src/tools/mcp.ts"),
    "Should generate src/tools/mcp.ts when mcpServers are configured",
  );

  const mcpFile = files.find((f) => f.path === "src/tools/mcp.ts");
  assert.ok(mcpFile, "Should have MCP tools file");
  assert.ok(mcpFile!.content.includes("MCPClient"), "MCP file should use MCPClient");
});

test("Generator with chat mode generates startChatSession call", () => {
  const options: ProjectOptions = {
    ...baseOptions,
    modules: {
      ...baseOptions.modules,
      chatMode: true,
    },
  };

  const files = generateProjectFiles(options);
  const indexFile = files.find((f) => f.path === "src/index.ts");
  assert.ok(indexFile, "Should generate src/index.ts");

  assert.ok(
    indexFile!.content.includes("startChatSession"),
    "Generated code should call startChatSession when chatMode is enabled",
  );
});
