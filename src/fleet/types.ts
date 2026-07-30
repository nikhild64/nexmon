import type { Agent } from "../core/agent.js";
import type { AgentRunOptions } from "../core/types.js";
import type { AgentEvent } from "../events/types.js";
import type { LLMUsage } from "../providers/base.js";
import type { RiskLevel } from "../tools/governance.js";
import type { ToolContext } from "../tools/types.js";

export interface DelegationOptions {
  agent: Agent;
  input: string | AgentRunOptions;
  parentRunId?: string;
  parentEventId?: string;
  depth?: number;
  maxDelegationDepth?: number;
  transferMemory?: boolean;
}

export interface DelegationResult {
  output: string;
  status: "completed" | "failed" | "paused";
  runId: string;
  subagentName: string;
  usage?: LLMUsage;
  events?: AgentEvent[];
  depth: number;
}

export interface SubagentToolOptions {
  name?: string;
  description?: string;
  riskLevel?: RiskLevel;
  requiresApproval?: (
    input: Record<string, unknown>,
    context?: ToolContext,
  ) => boolean | Promise<boolean>;
}

export interface FleetTask {
  id?: string;
  agent: Agent;
  input: string | AgentRunOptions;
}

export interface FleetRunOptions {
  concurrency?: number;
  parentRunId?: string;
  maxDelegationDepth?: number;
}

export interface FleetTaskResult {
  taskId: string;
  agentName: string;
  result: DelegationResult;
}

export interface FleetRunResult {
  results: FleetTaskResult[];
  totalUsage: LLMUsage;
  hasErrors: boolean;
}
