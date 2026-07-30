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
  const nonWebIdx = args.indexOf("--no-web");
  if (nonWebIdx !== -1) {
    runCliNonInteractive(args);
    return;
  }

  // Default behavior: Launch Web Builder UI
  console.log("==========================================");
  console.log("   🚀 Nexmon AI Agent Project Builder    ");
  console.log("==========================================");

  const portFlagIdx = args.indexOf("--port");
  const port = portFlagIdx !== -1 && args[portFlagIdx + 1] ? Number.parseInt(args[portFlagIdx + 1], 10) : 3333;

  try {
    await startWebBuilderServer({ port, openBrowser: true });
  } catch (err) {
    console.error("Failed to start Web Builder UI server:", err);
    process.exit(1);
  }
}

function runCliNonInteractive(args: string[]) {
  const targetDirArg = args.find((a) => !a.startsWith("-")) || "my-nexmon-agent";
  const name = path.basename(targetDirArg);
  const targetDir = path.resolve(process.cwd(), targetDirArg);

  console.log(`⚡ Generating Nexmon project '${name}' in ${targetDir}...`);

  const options: ProjectOptions = {
    projectName: name,
    packageManager: "npm",
    outputDir: targetDir,
    provider: {
      baseUrl: "https://api.openai.com/v1",
      apiKeyEnvVar: "NEXMON_API_KEY",
      model: "gpt-4o",
    },
    modules: {
      governance: true,
      eventSourcing: true,
      tieredMemory: true,
      mcpFleet: false,
      telemetry: true,
    },
  };

  const files = generateProjectFiles(options);
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of files) {
    const fullPath = path.join(targetDir, file.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, "utf-8");
  }

  console.log(`\n✅ Project successfully created! (${files.length} files)\n`);
  console.log("Next steps:");
  console.log(`  cd ${targetDirArg}`);
  console.log("  npm install");
  console.log("  npm run dev\n");
}

function printHelp() {
  console.log(`
Nexmon AI Agent SDK - Project Scaffolder CLI

Usage:
  npx create-nexmon                    Launch interactive Web GUI Builder
  npx nexmon ui                        Launch interactive Web GUI Builder
  npx create-nexmon <dir> --no-web     Generate project directly via CLI

Options:
  --port <number>     Set custom port for Web GUI server (default: 3333)
  --no-web            Generate project in CLI non-interactive mode
  --help, -h          Show this help message
`);
}

main().catch((err) => {
  console.error("Error in Nexmon CLI:", err);
  process.exit(1);
});
