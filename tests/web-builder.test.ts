import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { generateProjectFiles, type ProjectOptions } from "../src/cli/generator.js";
import { startWebBuilderServer } from "../src/cli/server.js";

test("Generator Engine - produces valid project structure", () => {
  const options: ProjectOptions = {
    projectName: "test-agent-app",
    description: "Test agent description",
    packageManager: "bun",
    outputDir: "./tmp-test-app",
    provider: {
      baseUrl: "https://api.deepseek.com/v1",
      apiKeyEnvVar: "NEXMON_API_KEY",
      model: "deepseek-chat",
    },
    modules: {
      governance: true,
      eventSourcing: true,
      tieredMemory: true,
      mcpFleet: true,
      telemetry: true,
    },
    customTools: [{ name: "db_query", description: "Execute SQL query", riskLevel: "HIGH" }],
    mcpServers: [
      {
        name: "fs-server",
        transport: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-filesystem"],
      },
    ],
  };

  const files = generateProjectFiles(options);
  assert.ok(files.length >= 6, "Should generate at least 6 project files");

  const filePaths = files.map((f) => f.path);
  assert.ok(filePaths.includes("package.json"));
  assert.ok(filePaths.includes("tsconfig.json"));
  assert.ok(filePaths.includes("biome.json"));
  assert.ok(filePaths.includes(".env"));
  assert.ok(filePaths.includes("README.md"));
  assert.ok(filePaths.includes("src/config/env.ts"));
  assert.ok(filePaths.includes("src/config/provider.ts"));
  assert.ok(filePaths.includes("src/tools/custom-tools.ts"));
  assert.ok(filePaths.includes("src/tools/mcp.ts"));
  assert.ok(filePaths.includes("src/memory/store.ts"));
  assert.ok(filePaths.includes("src/agent/agent.ts"));
  assert.ok(filePaths.includes("src/index.ts"));

  const toolsTs = files.find((f) => f.path === "src/tools/custom-tools.ts")?.content || "";
  assert.ok(
    toolsTs.includes("db_queryTool"),
    "Should generate custom tool db_queryTool in src/tools/custom-tools.ts",
  );

  const mcpTs = files.find((f) => f.path === "src/tools/mcp.ts")?.content || "";
  assert.ok(mcpTs.includes("MCPClient"), "Should include MCPClient import in src/tools/mcp.ts");
  assert.ok(
    mcpTs.includes("StdioMCPTransport"),
    "Should include StdioMCPTransport import in src/tools/mcp.ts",
  );

  const agentTs = files.find((f) => f.path === "src/agent/agent.ts")?.content || "";
  assert.ok(agentTs.includes("createAgent"), "Should create agent in src/agent/agent.ts");

  const indexTs = files.find((f) => f.path === "src/index.ts")?.content || "";
  assert.ok(indexTs.includes("buildAgent"), "Should import buildAgent in src/index.ts");
});

import type { AddressInfo } from "node:net";

test("Web Server Endpoints - /api/preview & /api/generate", async () => {
  const server = await startWebBuilderServer({ port: 0, openBrowser: false });
  const port = (server.address() as AddressInfo).port;

  try {
    // 1. Test POST /api/preview
    const previewRes = await fetch(`http://localhost:${port}/api/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "api-test-app",
        packageManager: "npm",
        outputDir: "./tmp-api-app",
        provider: {
          baseUrl: "https://api.openai.com/v1",
          apiKeyEnvVar: "API_KEY",
          model: "gpt-4o",
        },
        modules: {
          governance: false,
          eventSourcing: false,
          tieredMemory: false,
          mcpFleet: false,
          telemetry: false,
        },
      }),
    });

    const previewData = (await previewRes.json()) as {
      success: boolean;
      files: Array<{ path: string }>;
    };
    assert.strictEqual(previewRes.status, 200);
    assert.strictEqual(previewData.success, true);
    assert.ok(previewData.files.length >= 6);

    // 2. Test POST /api/generate (writes to local disk)
    const tmpOutputDir = path.join(process.cwd(), "tmp-generated-agent-test");

    const genRes = await fetch(`http://localhost:${port}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "tmp-generated-agent-test",
        packageManager: "npm",
        outputDir: tmpOutputDir,
        provider: {
          baseUrl: "https://api.openai.com/v1",
          apiKeyEnvVar: "API_KEY",
          model: "gpt-4o",
        },
        modules: {
          governance: true,
          eventSourcing: true,
          tieredMemory: false,
          mcpFleet: false,
          telemetry: false,
        },
      }),
    });

    const genData = (await genRes.json()) as {
      success: boolean;
      targetDir: string;
      generatedFiles: string[];
    };
    assert.strictEqual(genRes.status, 200);
    assert.strictEqual(genData.success, true);
    assert.ok(fs.existsSync(tmpOutputDir), "Target directory should be created on disk");
    assert.ok(
      fs.existsSync(path.join(tmpOutputDir, "src", "index.ts")),
      "src/index.ts should exist on disk",
    );

    // Clean up temporary directory
    fs.rmSync(tmpOutputDir, { recursive: true, force: true });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
