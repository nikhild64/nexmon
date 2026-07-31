import type { LLMMessage, LLMResponse } from "../providers/base.js";
import type { GovernanceEvaluation } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalRequest } from "../tools/interrupt.js";

export type AgentEventType =
  | "run_started"
  | "step_started"
  | "llm_call_started"
  | "llm_call_completed"
  | "governance_evaluated"
  | "approval_requested"
  | "approval_resolved"
  | "tool_call_requested"
  | "tool_call_executed"
  | "step_completed"
  | "run_paused"
  | "run_completed"
  | "run_failed"
  | "text_streamed"
  | "tool_call_streamed"
  | "token_budget_exceeded";

export interface BaseAgentEvent {
  id: string;
  runId: string;
  timestamp: number;
  sequence: number;
  stepNumber?: number;
}

export interface RunStartedEvent extends BaseAgentEvent {
  type: "run_started";
  payload: {
    agentName?: string;
    instructions?: string;
    prompt?: string;
    initialMessages?: LLMMessage[];
  };
}

export interface StepStartedEvent extends BaseAgentEvent {
  type: "step_started";
  stepNumber: number;
  payload: Record<string, never>;
}

export interface LLMCallStartedEvent extends BaseAgentEvent {
  type: "llm_call_started";
  stepNumber: number;
  payload: {
    messages: LLMMessage[];
    temperature?: number;
  };
}

export interface LLMCallCompletedEvent extends BaseAgentEvent {
  type: "llm_call_completed";
  stepNumber: number;
  payload: {
    response: LLMResponse;
  };
}

export interface GovernanceEvaluatedEvent extends BaseAgentEvent {
  type: "governance_evaluated";
  stepNumber: number;
  payload: {
    toolName: string;
    args: unknown;
    evaluation: GovernanceEvaluation;
  };
}

export interface ApprovalRequestedEvent extends BaseAgentEvent {
  type: "approval_requested";
  stepNumber: number;
  payload: {
    request: ApprovalRequest;
  };
}

export interface ApprovalResolvedEvent extends BaseAgentEvent {
  type: "approval_resolved";
  stepNumber: number;
  payload: {
    requestId: string;
    toolName: string;
    decision: ApprovalDecision;
  };
}

export interface ToolCallRequestedEvent extends BaseAgentEvent {
  type: "tool_call_requested";
  stepNumber: number;
  payload: {
    toolCallId: string;
    toolName: string;
    args: unknown;
  };
}

export interface ToolCallExecutedEvent extends BaseAgentEvent {
  type: "tool_call_executed";
  stepNumber: number;
  payload: {
    toolCallId: string;
    toolName: string;
    args: unknown;
    result?: unknown;
    error?: string;
    isDryRun?: boolean;
  };
}

export interface StepCompletedEvent extends BaseAgentEvent {
  type: "step_completed";
  stepNumber: number;
  payload: Record<string, never>;
}

export interface RunPausedEvent extends BaseAgentEvent {
  type: "run_paused";
  stepNumber: number;
  payload: {
    pendingApproval: ApprovalRequest;
  };
}

export interface RunCompletedEvent extends BaseAgentEvent {
  type: "run_completed";
  payload: {
    finalText: string;
    status: "completed" | "paused" | "failed" | "budget_exceeded";
  };
}

export interface RunFailedEvent extends BaseAgentEvent {
  type: "run_failed";
  payload: {
    error: string;
  };
}

export interface TextStreamedEvent extends BaseAgentEvent {
  type: "text_streamed";
  stepNumber: number;
  payload: { textDelta: string };
}

export interface ToolCallStreamedEvent extends BaseAgentEvent {
  type: "tool_call_streamed";
  stepNumber: number;
  payload: { toolCallDelta: unknown };
}

export interface TokenBudgetExceededEvent extends BaseAgentEvent {
  type: "token_budget_exceeded";
  stepNumber: number;
  payload: {
    budgetType: "prompt_tokens" | "completion_tokens" | "total_tokens";
    limit: number;
    actual: number;
  };
}

export type AgentEvent =
  | RunStartedEvent
  | StepStartedEvent
  | LLMCallStartedEvent
  | LLMCallCompletedEvent
  | GovernanceEvaluatedEvent
  | ApprovalRequestedEvent
  | ApprovalResolvedEvent
  | ToolCallRequestedEvent
  | ToolCallExecutedEvent
  | StepCompletedEvent
  | RunPausedEvent
  | RunCompletedEvent
  | RunFailedEvent
  | TextStreamedEvent
  | ToolCallStreamedEvent
  | TokenBudgetExceededEvent;

export interface EventStore {
  append(event: AgentEvent): Promise<void>;
  getEvents(runId: string): Promise<AgentEvent[]>;
  getEventsUpToStep(runId: string, stepNumber: number): Promise<AgentEvent[]>;
  listRuns(): Promise<string[]>;
}

export interface ReconstructedState {
  runId: string;
  messages: LLMMessage[];
  lastStepNumber: number;
  status: "completed" | "paused" | "failed" | "running" | "budget_exceeded";
  pendingApproval?: ApprovalRequest;
  finalText?: string;
  governanceResults?: unknown[];
  pendingToolCalls?: unknown[];
  streamedText?: string;
}

export interface ResumeFromStoreOptions {
  runId: string;
  stepNumber?: number;
  decision?: ApprovalDecision;
  eventStore: EventStore;
  extraPrompt?: string;
  signal?: AbortSignal;
}
