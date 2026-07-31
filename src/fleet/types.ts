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
  status: "completed" | "failed" | "paused" | "budget_exceeded";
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

// ==================== Swarm Orchestration Types ====================

export interface SwarmRunOptions {
  maxHandoffs?: number;
  initialAgent?: Agent;
  sharedContext?: Record<string, unknown>;
  parentRunId?: string;
}

export interface SwarmRunResult {
  finalOutput: string;
  activeAgentName: string;
  handoffCount: number;
  totalUsage: LLMUsage;
  events: AgentEvent[];
  sharedContext: Record<string, unknown>;
}

// ==================== DAG Workflow Engine Types ====================

export type WorkflowState = Record<string, unknown>;

export interface WorkflowNode {
  id: string;
  agent?: Agent;
  handler?: (state: WorkflowState) => Promise<WorkflowState> | WorkflowState;
}

export interface WorkflowEdge {
  from: string;
  to: string | ((state: WorkflowState) => string | Promise<string>);
}

export interface WorkflowRunResult {
  status: "completed" | "failed";
  finalState: WorkflowState;
  executedNodes: string[];
  totalUsage: LLMUsage;
  error?: string;
}

// ==================== Consensus & Debate Types ====================

export interface DebateOptions {
  worker: Agent;
  reviewer: Agent;
  task: string;
  maxIterations?: number;
  checkApproval?: (reviewerOutput: string) => boolean | Promise<boolean>;
}

export interface DebateResult {
  approved: boolean;
  iterations: number;
  finalOutput: string;
  history: Array<{ round: number; workerOutput: string; reviewerOutput: string }>;
  totalUsage: LLMUsage;
}

export interface MajorityVotingOptions {
  agents: Agent[];
  synthesizer?: Agent;
  prompt: string;
}

export interface MajorityVotingResult {
  finalOutput: string;
  individualOutputs: Array<{ agentName: string; output: string }>;
  totalUsage: LLMUsage;
}
