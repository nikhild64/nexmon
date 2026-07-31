export type LLMRole = "system" | "user" | "assistant" | "tool";

export interface LLMToolCallFunction {
  name: string;
  arguments: string;
}

export interface LLMToolCall {
  id: string;
  type: "function";
  function: LLMToolCallFunction;
}

export interface LLMMessage {
  role: LLMRole;
  content?: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: LLMToolCall[];
  cache_control?: { type: "ephemeral" };
}

export interface LLMFunctionDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LLMToolDefinition {
  type: "function";
  function: LLMFunctionDefinition;
}

export interface LLMGenerateOptions {
  messages: LLMMessage[];
  tools?: LLMToolDefinition[];
  tool_choice?: "auto" | "required" | "none" | { type: "function"; function: { name: string } };
  temperature?: number;
  max_tokens?: number;
  response_format?:
    | { type: "json_schema"; json_schema: Record<string, unknown> }
    | { type: "json_object" }
    | { type: "text" };
  signal?: AbortSignal;
}

export interface LLMUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface LLMResponse {
  message: LLMMessage;
  finish_reason: "stop" | "tool_calls" | "length" | "content_filter" | string;
  usage?: LLMUsage;
}

export interface LLMStreamDelta {
  role?: LLMRole;
  content?: string;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    type?: string;
    function?: {
      name?: string;
      arguments?: string;
    };
  }>;
}

export interface LLMStreamChunk {
  delta: LLMStreamDelta;
  finish_reason?: string | null;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate(options: LLMGenerateOptions): Promise<LLMResponse>;
  stream(options: LLMGenerateOptions): AsyncIterable<LLMStreamChunk>;
}
