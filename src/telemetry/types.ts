export interface SpanContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

export interface SpanOptions {
  attributes?: Record<string, string | number | boolean>;
  startTime?: number;
  parentContext?: SpanContext;
}

export interface Span {
  readonly context: SpanContext;
  setAttribute(key: string, value: string | number | boolean): this;
  setAttributes(attributes: Record<string, string | number | boolean>): this;
  setStatus(status: "ok" | "error", message?: string): this;
  recordException(error: Error | string): this;
  end(endTime?: number): void;
}

export interface TelemetryMetrics {
  runCount: number;
  stepCount: number;
  llmCallCount: number;
  toolCallCount: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  totalDurationMs: number;
}

export interface TelemetryProvider {
  readonly name: string;
  startSpan(name: string, options?: SpanOptions): Span;
  withSpan<T>(span: Span, fn: () => Promise<T>): Promise<T>;
  getMetrics(): TelemetryMetrics;
  shutdown(): Promise<void>;
}

export interface CostEstimate {
  promptCostUsd: number;
  completionCostUsd: number;
  totalCostUsd: number;
  currency: string;
}

export interface ModelPricing {
  promptPricePer1k: number;
  completionPricePer1k: number;
}
