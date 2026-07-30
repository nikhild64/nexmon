import type { LLMMessage, LLMProvider, LLMResponse, LLMUsage } from "../providers/base.js";
import type { Tool } from "../tools/types.js";

export interface AgentConfig {
  name?: string;
  instructions?: string;
  provider: LLMProvider;
  tools?: Tool[];
  maxSteps?: number;
  temperature?: number;
}

export interface AgentRunOptions {
  prompt?: string;
  messages?: LLMMessage[];
  signal?: AbortSignal;
}

export interface ExecutedToolCall {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  error?: string;
}

export interface StepResult {
  stepNumber: number;
  response: LLMResponse;
  toolCallsExecuted: ExecutedToolCall[];
}

export interface AgentRunResult {
  text: string;
  messages: LLMMessage[];
  steps: StepResult[];
  usage: LLMUsage;
}
