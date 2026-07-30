import type {
  Span,
  SpanContext,
  SpanOptions,
  TelemetryMetrics,
  TelemetryProvider,
} from "./types.js";

export class InMemorySpan implements Span {
  public readonly context: SpanContext;
  public readonly name: string;
  public readonly attributes: Record<string, string | number | boolean> = {};
  public status: "ok" | "error" = "ok";
  public statusMessage?: string;
  public exception?: Error | string;
  public startTime: number;
  public endTime?: number;
  public isEnded = false;

  constructor(name: string, options: SpanOptions = {}) {
    this.name = name;
    this.startTime = options.startTime || Date.now();
    const traceId =
      options.parentContext?.traceId ||
      `tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const spanId = `sp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.context = {
      traceId,
      spanId,
      parentSpanId: options.parentContext?.spanId,
    };
    if (options.attributes) {
      this.setAttributes(options.attributes);
    }
  }

  setAttribute(key: string, value: string | number | boolean): this {
    this.attributes[key] = value;
    return this;
  }

  setAttributes(attributes: Record<string, string | number | boolean>): this {
    Object.assign(this.attributes, attributes);
    return this;
  }

  setStatus(status: "ok" | "error", message?: string): this {
    this.status = status;
    this.statusMessage = message;
    return this;
  }

  recordException(error: Error | string): this {
    this.exception = error;
    this.status = "error";
    return this;
  }

  end(endTime?: number): void {
    if (this.isEnded) return;
    this.endTime = endTime || Date.now();
    this.isEnded = true;
  }
}

export class InMemoryTelemetry implements TelemetryProvider {
  public readonly name = "in-memory";
  public readonly spans: InMemorySpan[] = [];

  startSpan(name: string, options?: SpanOptions): Span {
    const span = new InMemorySpan(name, options);
    this.spans.push(span);
    return span;
  }

  async withSpan<T>(span: Span, fn: () => Promise<T>): Promise<T> {
    try {
      const result = await fn();
      span.setStatus("ok");
      return result;
    } catch (err) {
      span.recordException(err instanceof Error ? err : String(err));
      throw err;
    } finally {
      span.end();
    }
  }

  getMetrics(): TelemetryMetrics {
    let runCount = 0;
    let stepCount = 0;
    let llmCallCount = 0;
    let toolCallCount = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalTokens = 0;
    let totalEstimatedCostUsd = 0;
    let totalDurationMs = 0;

    for (const span of this.spans) {
      if (span.name === "agent.run") {
        runCount++;
        if (span.endTime && span.startTime) {
          totalDurationMs += span.endTime - span.startTime;
        }
      } else if (span.name === "agent.step") {
        stepCount++;
      } else if (span.name === "llm.generate") {
        llmCallCount++;
        const pTokens = Number(span.attributes["llm.prompt_tokens"] || 0);
        const cTokens = Number(span.attributes["llm.completion_tokens"] || 0);
        const cost = Number(span.attributes["llm.estimated_cost_usd"] || 0);
        totalPromptTokens += pTokens;
        totalCompletionTokens += cTokens;
        totalTokens += pTokens + cTokens;
        totalEstimatedCostUsd += cost;
      } else if (span.name === "tool.execute") {
        toolCallCount++;
      }
    }

    return {
      runCount,
      stepCount,
      llmCallCount,
      toolCallCount,
      totalPromptTokens,
      totalCompletionTokens,
      totalTokens,
      totalEstimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(6)),
      totalDurationMs,
    };
  }

  async shutdown(): Promise<void> {
    // Keep spans in memory for inspection unless explicitly cleared
  }

  clear(): void {
    this.spans.length = 0;
  }
}
