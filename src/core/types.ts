import type { LLMMessage, LLMProvider, LLMResponse, LLMUsage } from "../providers/base.js";
import type { GovernanceEvaluation, GovernancePolicy } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalHandler, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";

export interface AgentConfig {
  name?: string;
  instructions?: string;
  provider: LLMProvider;
  // biome-ignore lint/suspicious/noExplicitAny: Heterogeneous tool list support
  tools?: Tool<any, any>[];
  maxSteps?: number;
  temperature?: number;
  governancePolicy?: GovernancePolicy;
  onApprovalRequest?: ApprovalHandler;
}

export interface AgentRunOptions {
  prompt?: string;
  messages?: LLMMessage[];
  signal?: AbortSignal;
  onApprovalRequest?: ApprovalHandler;
}

export interface ExecutedToolCall {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  error?: string;
  governanceEvaluation?: GovernanceEvaluation;
  approvalDecision?: ApprovalDecision;
}

export interface StepResult {
  stepNumber: number;
  response: LLMResponse;
  toolCallsExecuted: ExecutedToolCall[];
}

export interface AgentRunResult {
  status: "completed" | "paused" | "failed";
  text: string;
  messages: LLMMessage[];
  steps: StepResult[];
  usage: LLMUsage;
  pendingApproval?: ApprovalRequest;
}
