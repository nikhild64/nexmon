#!/usr/bin/env node

import * as fs from "node:fs";
import * as path from "node:path";
import { generateProjectFiles, type ProjectOptions } from "./generator.js";
import { startWebBuilderServer } from "./server.js";

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }

  // CLI non-interactive flag mode check
  const isNonInteractive =
    args.includes("--no-web") ||
    args.includes("--yes") ||
    args.includes("-y") ||
    args.includes("--cli") ||
    args.includes("--non-interactive") ||
    args[0] === "create" ||
    (args[0] === "init" && args.length > 1 && args[1] !== "ui");

  if (isNonInteractive) {
    runCliNonInteractive(args);
    return;
  }

  // Default behavior: Launch Web Builder UI
  console.log("==========================================");
  console.log("   Nexmon AI Agent Project Builder        ");
  console.log("==========================================");

  const portFlagIdx = args.indexOf("--port");
  const port = portFlagIdx !== -1 && args[portFlagIdx + 1] ? Number.parseInt(args[portFlagIdx + 1], 10) : 3456;

  try {
    await startWebBuilderServer({ port, openBrowser: true });
  } catch (err) {
    console.error("Failed to start Web Builder UI server:", err);
    process.exit(1);
  }
}

function runCliNonInteractive(args: string[]) {
  // Parse target directory name
  const filteredPositional = args.filter(
    (a) => !a.startsWith("-") && a !== "create" && a !== "init" && a !== "ui"
  );
  const targetDirArg = filteredPositional[0] || "my-nexmon-agent";
  const name = path.basename(targetDirArg) || "my-nexmon-agent";
  const targetDir = path.resolve(process.cwd(), targetDirArg);

  console.log("==========================================");
  console.log("   Nexmon Direct CLI Project Generator    ");
  console.log("==========================================");
  console.log(`Generating default Nexmon agent project '${name}' in ${targetDir}...\n`);

  const options: ProjectOptions = {
    projectName: name,
    description: "Production AI Agent powered by Nexmon SDK",
    packageManager: "npm",
    outputDir: targetDir,
    provider: {
      baseUrl: "https://api.openai.com/v1",
      apiKeyEnvVar: "NEXMON_API_KEY",
      model: "gpt-4o",
    },
    modules: {
      governance: true,
      governanceApprovalRisk: "HIGH",
      eventSourcing: true,
      tieredMemory: true,
      memoryBackend: "InMemory",
      mcpFleet: false,
      multiAgentOrchestration: true,
      securityGuardrails: true,
      standardTools: true,
      selectedStandardTools: ["httpFetch", "filesystem", "codeInterpreter"],
      telemetry: true,
      telemetryServiceName: name,
    },
  };

  const files = generateProjectFiles(options);
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of files) {
    const fullPath = path.join(targetDir, file.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, "utf-8");
    console.log(`  Created ${file.path}`);
  }

  console.log(`\n[SUCCESS] Default Nexmon Agent project successfully scaffolded! (${files.length} files)\n`);
  console.log("Next steps:");
  console.log(`  1. cd ${targetDirArg}`);
  console.log("  2. npm install");
  console.log("  3. Set NEXMON_API_KEY in .env");
  console.log("  4. npm run dev\n");
}

function printHelp() {
  console.log(`
Nexmon AI Agent SDK - Project Scaffolder CLI

Usage:
  npx nexmon                          Launch interactive Web Studio Builder
  npx create-nexmon                   Launch interactive Web Studio Builder
  npx nexmon create <project-name>    Scaffold default agent project via CLI (Non-UI)
  npx nexmon init --yes               Scaffold default agent project via CLI (Non-UI)
  npx nexmon init --no-web <dir>      Scaffold default agent project via CLI (Non-UI)

Options:
  --yes, -y                           Skip Web UI and use default project settings
  --no-web, --cli                     Headless non-interactive CLI generator
  --port <number>                     Set custom port for Web Studio server (default: 3456)
  --help, -h                          Show this help message
`);
}

main().catch((err) => {
  console.error("Error in Nexmon CLI:", err);
  process.exit(1);
});
