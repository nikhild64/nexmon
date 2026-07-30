import type { EventStore } from "../events/types.js";
import type { ShortTermMemory, VectorStore, WorkingMemory } from "../memory/index.js";
import type { LLMMessage, LLMProvider, LLMResponse, LLMUsage } from "../providers/base.js";
import type { GovernanceEvaluation, GovernancePolicy } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalHandler, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";

export interface AgentConfig {
  name?: string;
  runId?: string;
  instructions?: string;
  provider: LLMProvider;
  // biome-ignore lint/suspicious/noExplicitAny: Heterogeneous tool list support
  tools?: Tool<any, any>[];
  maxSteps?: number;
  temperature?: number;
  governancePolicy?: GovernancePolicy;
  onApprovalRequest?: ApprovalHandler;
  eventStore?: EventStore;
  workingMemory?: WorkingMemory;
  shortTermMemory?: ShortTermMemory;
  vectorStore?: VectorStore;
}

export interface AgentRunOptions {
  runId?: string;
  prompt?: string;
  messages?: LLMMessage[];
  signal?: AbortSignal;
  onApprovalRequest?: ApprovalHandler;
  eventStore?: EventStore;
  workingMemory?: WorkingMemory;
  shortTermMemory?: ShortTermMemory;
  vectorStore?: VectorStore;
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
  runId: string;
  status: "completed" | "paused" | "failed";
  text: string;
  messages: LLMMessage[];
  steps: StepResult[];
  usage: LLMUsage;
  pendingApproval?: ApprovalRequest;
}
