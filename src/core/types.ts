import type { z } from "zod";
import type { AgentEvent } from "../events/types.js";
import type { EventStore } from "../events/types.js";
import type { ShortTermMemory, VectorStore, WorkingMemory } from "../memory/index.js";
import type { LLMMessage, LLMProvider, LLMResponse, LLMUsage } from "../providers/base.js";
import type { ProviderOptions } from "../providers/openai-compat.js";
import type { TelemetryProvider } from "../telemetry/types.js";
import type { GovernanceEvaluation, GovernancePolicy } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalHandler, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";

import type { SecurityContext, SecurityGuardrailConfig } from "../security/types.js";

export interface TokenBudget {
  maxPromptTokens?: number;
  maxCompletionTokens?: number;
  maxTotalTokens?: number;
}

export interface AgentConfig<TContext extends Record<string, unknown> = Record<string, unknown>> {
  name?: string;
  runId?: string;
  instructions?: string;
  provider?: LLMProvider;
  model?: string;
  providerOptions?: ProviderOptions;
  // biome-ignore lint/suspicious/noExplicitAny: Heterogeneous tool list support
  tools?: Tool<any, any, any>[];
  maxSteps?: number;
  temperature?: number;
  governancePolicy?: GovernancePolicy;
  onApprovalRequest?: ApprovalHandler;
  eventStore?: EventStore;
  workingMemory?: WorkingMemory;
  shortTermMemory?: ShortTermMemory;
  vectorStore?: VectorStore;
  telemetry?: TelemetryProvider;
  verbose?: boolean;
  onStep?: (step: StepResult) => void | Promise<void>;
  onEvent?: (event: AgentEvent) => void | Promise<void>;
  securityContext?: SecurityContext;
  guardrails?: SecurityGuardrailConfig;
  // biome-ignore lint/suspicious/noExplicitAny: Structured output response schema
  responseSchema?: z.ZodType<any>;
  maxRetries?: number;
  timeoutMs?: number;
  context?: TContext;
  parallelToolExecution?: boolean;
  tokenBudget?: TokenBudget;
  promptCaching?: boolean;
}

export interface AgentRunOptions<TContext extends Record<string, unknown> = Record<string, unknown>> {
  runId?: string;
  prompt?: string;
  messages?: LLMMessage[];
  signal?: AbortSignal;
  verbose?: boolean;
  onStep?: (step: StepResult) => void | Promise<void>;
  onEvent?: (event: AgentEvent) => void | Promise<void>;
  onApprovalRequest?: ApprovalHandler;
  eventStore?: EventStore;
  workingMemory?: WorkingMemory;
  shortTermMemory?: ShortTermMemory;
  vectorStore?: VectorStore;
  telemetry?: TelemetryProvider;
  securityContext?: SecurityContext;
  guardrails?: SecurityGuardrailConfig;
  stream?: boolean;
  context?: TContext;
  dryRun?: boolean;
  dryRunMocks?: Record<string, unknown>;
}

export interface ExecutedToolCall {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  error?: string;
  governanceEvaluation?: GovernanceEvaluation;
  approvalDecision?: ApprovalDecision;
  isDryRun?: boolean;
}

export interface StepResult {
  stepNumber: number;
  response: LLMResponse;
  toolCallsExecuted: ExecutedToolCall[];
  durationMs?: number;
}

export interface ExtendedUsage extends LLMUsage {
  estimatedCostUsd?: number;
  totalDurationMs?: number;
}

export interface AgentRunResult {
  runId: string;
  status: "completed" | "paused" | "failed" | "budget_exceeded";
  text: string;
  messages: LLMMessage[];
  steps: StepResult[];
  usage: ExtendedUsage;
  pendingApproval?: ApprovalRequest;
}
