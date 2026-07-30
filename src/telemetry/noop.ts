import type {
  Span,
  SpanContext,
  SpanOptions,
  TelemetryMetrics,
  TelemetryProvider,
} from "./types.js";

export class NoopSpan implements Span {
  public readonly context: SpanContext = {
    traceId: "noop-trace-id",
    spanId: "noop-span-id",
  };

  setAttribute(_key: string, _value: string | number | boolean): this {
    return this;
  }

  setAttributes(_attributes: Record<string, string | number | boolean>): this {
    return this;
  }

  setStatus(_status: "ok" | "error", _message?: string): this {
    return this;
  }

  recordException(_error: Error | string): this {
    return this;
  }

  end(_endTime?: number): void {}
}

export class NoopTelemetry implements TelemetryProvider {
  public readonly name = "noop";

  startSpan(_name: string, _options?: SpanOptions): Span {
    return new NoopSpan();
  }

  async withSpan<T>(_span: Span, fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  getMetrics(): TelemetryMetrics {
    return {
      runCount: 0,
      stepCount: 0,
      llmCallCount: 0,
      toolCallCount: 0,
      totalPromptTokens: 0,
      totalCompletionTokens: 0,
      totalTokens: 0,
      totalEstimatedCostUsd: 0,
      totalDurationMs: 0,
    };
  }

  async shutdown(): Promise<void> {}
}

export const noopTelemetry = new NoopTelemetry();
