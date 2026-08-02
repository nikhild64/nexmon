#!/usr/bin/env node

import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { type ProjectOptions, generateProjectFiles } from "./generator.js";
import { startWebBuilderServer } from "./server.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getCurrentSDKVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, "../../package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
      if (pkg.version) return pkg.version;
    }
  } catch (_) {}
  return "1.0.2";
}

export interface ResolvedVersionInfo {
  versionSpec: string;
  latestVersion: string;
  currentVersion: string;
  isNewerAvailable: boolean;
}

async function resolveNexmonVersion(): Promise<ResolvedVersionInfo> {
  const currentVersion = getCurrentSDKVersion();
  let latestVersion = currentVersion;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch("https://registry.npmjs.org/nexmon/latest", {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { version?: string };
      if (data.version) {
        latestVersion = data.version;
      }
    }
  } catch (_err) {
    // Ignore timeout / offline errors
  }

  const cleanLatest = latestVersion.replace(/[^0-9.]/g, "");
  const cleanCurrent = currentVersion.replace(/[^0-9.]/g, "");
  const isNewerAvailable =
    cleanLatest !== cleanCurrent &&
    cleanLatest.localeCompare(cleanCurrent, undefined, { numeric: true }) > 0;

  return {
    versionSpec: `^${latestVersion}`,
    latestVersion,
    currentVersion,
    isNewerAvailable,
  };
}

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
    await runCliNonInteractive(args);
    return;
  }

  // Default behavior: Launch Web Builder UI
  console.log("==========================================");
  console.log("   Nexmon AI Agent Project Builder        ");
  console.log("==========================================");

  const portFlagIdx = args.indexOf("--port");
  const port =
    portFlagIdx !== -1 && args[portFlagIdx + 1] ? Number.parseInt(args[portFlagIdx + 1], 10) : 3456;

  try {
    await startWebBuilderServer({ port, openBrowser: true });
  } catch (err) {
    console.error("Failed to start Web Builder UI server:", err);
    process.exit(1);
  }
}

function detectPackageManager(args: string[]): "npm" | "bun" | "pnpm" {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--bun") return "bun";
    if (arg === "--pnpm") return "pnpm";
    if (arg === "--npm") return "npm";
    if (arg.startsWith("--pm=") || arg.startsWith("--package-manager=")) {
      const pm = arg.split("=")[1]?.toLowerCase();
      if (pm === "bun" || pm === "pnpm" || pm === "npm") return pm;
    }
    if ((arg === "--pm" || arg === "--package-manager") && args[i + 1]) {
      const pm = args[i + 1].toLowerCase();
      if (pm === "bun" || pm === "pnpm" || pm === "npm") return pm;
    }
  }

  if (
    typeof (process as unknown as { versions?: { bun?: string } }).versions?.bun !== "undefined"
  ) {
    return "bun";
  }

  const userAgent = process.env.npm_config_user_agent || "";
  if (userAgent.startsWith("bun")) return "bun";
  if (userAgent.startsWith("pnpm")) return "pnpm";

  return "npm";
}

async function runCliNonInteractive(args: string[]) {
  // Parse target directory name
  const filteredPositional = args.filter(
    (a) => !a.startsWith("-") && a !== "create" && a !== "init" && a !== "ui",
  );
  const targetDirArg = filteredPositional[0] || "my-nexmon-agent";
  const targetDir = path.resolve(process.cwd(), targetDirArg);
  const rawBaseName = path.basename(targetDir);
  const name =
    rawBaseName && rawBaseName !== "." && rawBaseName !== "/" && rawBaseName !== "\\"
      ? rawBaseName
      : "my-nexmon-agent";
  const isCurrentDir = targetDir === process.cwd() || targetDirArg === ".";

  const pm = detectPackageManager(args);
  const installCmd = pm === "bun" ? "bun install" : pm === "pnpm" ? "pnpm install" : "npm install";
  const devCmd = pm === "bun" ? "bun run dev" : pm === "pnpm" ? "pnpm dev" : "npm run dev";

  console.log("==========================================");
  console.log("   Nexmon Direct CLI Project Generator    ");
  console.log("==========================================");
  console.log(
    `Generating default Nexmon agent project '${name}' in ${targetDir} (using ${pm})...\n`,
  );

  const { versionSpec, latestVersion, currentVersion, isNewerAvailable } =
    await resolveNexmonVersion();
  console.log(`Using Nexmon SDK dependency version: ${versionSpec}\n`);

  if (isNewerAvailable) {
    console.log(
      `[UPDATE AVAILABLE] Nexmon CLI v${latestVersion} is available on npm (running v${currentVersion}).`,
    );
    console.log(`   Run 'npx nexmon@latest create ${name}' to use the latest CLI features.\n`);
  }

  const options: ProjectOptions = {
    projectName: name,
    description: "Production AI Agent powered by Nexmon SDK",
    packageManager: pm,
    nexmonVersion: versionSpec,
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
      multiAgentOrchestration: false,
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

  console.log(
    `\n[SUCCESS] Default Nexmon Agent project successfully scaffolded! (${files.length} files)\n`,
  );

  const skipInstall = args.includes("--no-install") || args.includes("--skip-install");
  const shouldInstall = !skipInstall;

  if (shouldInstall) {
    console.log(`Installing dependencies in ${targetDir} using ${pm}...`);
    try {
      execSync(installCmd, { cwd: targetDir, stdio: "inherit" });
      console.log("\n[SUCCESS] Dependencies installed successfully.\n");
    } catch (err) {
      console.error(
        `\nWarning: Automated dependency installation failed (${err}). Please run '${installCmd}' manually.\n`,
      );
    }
  }

  console.log("Next steps:");
  let step = 1;
  if (!isCurrentDir) {
    console.log(`  ${step++}. cd ${targetDirArg}`);
  }
  if (skipInstall) {
    console.log(`  ${step++}. ${installCmd}`);
  }
  console.log(`  ${step++}. Set NEXMON_API_KEY in .env`);
  console.log(`  ${step++}. ${devCmd}\n`);
}

function printHelp() {
  console.log(`
Nexmon AI Agent SDK - Project Scaffolder CLI

Usage:
  npx nexmon                          Launch interactive Web Studio Builder
  npx nexmon create <project-name>    Scaffold default agent project via CLI (Non-UI)
  npx nexmon init --yes               Scaffold default agent project via CLI (Non-UI)
  npx nexmon init --no-web <dir>      Scaffold default agent project via CLI (Non-UI)

Options:
  --yes, -y                           Skip Web UI and use default project settings
  --no-web, --cli                     Headless non-interactive CLI generator
  --pm, --package-manager <pm>        Specify package manager (npm | bun | pnpm)
  --bun, --pnpm, --npm                Shortcut flags to set package manager
  --no-install, --skip-install        Skip automatic dependency installation after scaffolding
  --port <number>                     Set custom port for Web Studio server (default: 3456)
  --help, -h                          Show this help message
`);
}

main().catch((err) => {
  console.error("Error in Nexmon CLI:", err);
  process.exit(1);
});
