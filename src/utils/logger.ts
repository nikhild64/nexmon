import * as fs from "node:fs";
import * as path from "node:path";
import type { AgentRunResult } from "../core/types.js";

export interface TokenLogEntry {
  timestamp: string;
  agent: string;
  model: string;
  provider: string;
  steps: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd?: number;
  duration_ms?: number;
}

export interface LogTokenConsumptionOptions {
  agentName?: string;
  model?: string;
  providerName?: string;
  logFilePath?: string;
}

/**
 * Logs token consumption metrics to a git-ignored token-consumption.log file.
 * Formatted as structured JSON lines for easy reading by both humans and AI agents.
 */
export function logTokenConsumption(
  result: AgentRunResult,
  options: LogTokenConsumptionOptions = {},
): void {
  if (typeof process === "undefined") return;

  const logFile = options.logFilePath || path.join(process.cwd(), "token-consumption.log");
  const timestamp = new Date().toISOString();

  const entry: TokenLogEntry = {
    timestamp,
    agent: options.agentName || "Agent",
    model: options.model || "unknown",
    provider: options.providerName || "openai-compatible",
    steps: result.steps.length,
    prompt_tokens: result.usage.prompt_tokens,
    completion_tokens: result.usage.completion_tokens,
    total_tokens: result.usage.total_tokens,
    estimated_cost_usd: result.usage.estimatedCostUsd,
    duration_ms: result.usage.totalDurationMs,
  };

  const line = `${JSON.stringify(entry)}\n`;

  try {
    fs.appendFileSync(logFile, line, "utf-8");
  } catch {
    // Fail safe if file system access is restricted
  }
}
