import { getOtelEnvConfig } from "../utils/env.js";
import { InMemoryTelemetry } from "./in-memory.js";
import type {
  Span,
  SpanContext,
  SpanOptions,
  TelemetryMetrics,
  TelemetryProvider,
} from "./types.js";

export interface OTelConfig {
  serviceName?: string;
  endpoint?: string;
  attributes?: Record<string, string | number | boolean>;
}

export class OpenTelemetryTracer implements TelemetryProvider {
  public readonly name = "opentelemetry";
  private fallbackProvider: InMemoryTelemetry;
  private otelApi: unknown = null;
  private otelTracer: unknown = null;
  private isOtelAvailable = false;
  private config: OTelConfig;

  constructor(config: OTelConfig = {}) {
    const envConfig = getOtelEnvConfig();
    this.config = {
      serviceName: config.serviceName || envConfig.serviceName,
      endpoint: config.endpoint || envConfig.endpoint,
      attributes: config.attributes || {},
    };
    this.fallbackProvider = new InMemoryTelemetry();
    this.tryInitOtel();
  }

  private tryInitOtel(): void {
    try {
      // Dynamic require/import attempt for @opentelemetry/api without hard build break
      if (typeof require !== "undefined") {
        const api = require("@opentelemetry/api");
        if (api?.trace) {
          this.otelApi = api;
          // biome-ignore lint/suspicious/noExplicitAny: Dynamic OTel API call
          this.otelTracer = (api.trace as any).getTracer(
            this.config.serviceName || "nexmon-agent",
            "0.0.1",
          );
          this.isOtelAvailable = true;
        }
      }
    } catch {
      // @opentelemetry/api is optional peer dependency. Fallback smoothly to in-memory tracer.
      this.isOtelAvailable = false;
    }
  }

  startSpan(name: string, options: SpanOptions = {}): Span {
    if (this.isOtelAvailable && this.otelTracer) {
      try {
        // biome-ignore lint/suspicious/noExplicitAny: Dynamic OTel API interaction
        const tracer = this.otelTracer as any;
        // biome-ignore lint/suspicious/noExplicitAny: Dynamic OTel API interaction
        const api = this.otelApi as any;

        const otelAttributes = {
          "service.name": this.config.serviceName,
          ...this.config.attributes,
          ...options.attributes,
        };

        const otelSpan = tracer.startSpan(name, {
          attributes: otelAttributes,
          startTime: options.startTime,
        });

        const spanContext: SpanContext = {
          traceId: otelSpan.spanContext().traceId,
          spanId: otelSpan.spanContext().spanId,
          parentSpanId: options.parentContext?.spanId,
        };

        return {
          context: spanContext,
          setAttribute(key: string, value: string | number | boolean) {
            try {
              otelSpan.setAttribute(key, value);
            } catch {}
            return this;
          },
          setAttributes(attributes: Record<string, string | number | boolean>) {
            try {
              otelSpan.setAttributes(attributes);
            } catch {}
            return this;
          },
          setStatus(status: "ok" | "error", message?: string) {
            try {
              otelSpan.setStatus({
                code: status === "ok" ? api.SpanStatusCode.OK : api.SpanStatusCode.ERROR,
                message,
              });
            } catch {}
            return this;
          },
          recordException(error: Error | string) {
            try {
              const errObj = typeof error === "string" ? new Error(error) : error;
              otelSpan.recordException(errObj);
              otelSpan.setStatus({
                code: api.SpanStatusCode.ERROR,
                message: errObj.message,
              });
            } catch {}
            return this;
          },
          end(endTime?: number) {
            try {
              otelSpan.end(endTime);
            } catch {}
          },
        };
      } catch {
        // Fallback to in-memory span on any unexpected OTel API exception
        return this.fallbackProvider.startSpan(name, options);
      }
    }

    return this.fallbackProvider.startSpan(name, options);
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
    return this.fallbackProvider.getMetrics();
  }

  async shutdown(): Promise<void> {
    if (this.isOtelAvailable && this.otelApi) {
      try {
        // biome-ignore lint/suspicious/noExplicitAny: Dynamic OTel shutdown
        const api = this.otelApi as any;
        if (api.trace?.disable) {
          api.trace.disable();
        }
      } catch {}
    }
    await this.fallbackProvider.shutdown();
  }
}

/**
 * Creates an OpenTelemetry tracer instance auto-detecting environment variables or explicit config options.
 */
export function createTelemetry(config?: OTelConfig): TelemetryProvider {
  return new OpenTelemetryTracer(config);
}
