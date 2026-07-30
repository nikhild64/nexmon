import assert from "node:assert";
import { describe, it } from "node:test";
import { z } from "zod";
import { createAgent } from "../src/core/agent.js";
import { MockLLMProvider } from "../src/providers/mock.js";
import {
  InMemoryTelemetry,
  NoopTelemetry,
  calculateCost,
  createTelemetry,
  getModelPricing,
  registerModelPricing,
} from "../src/telemetry/index.js";
import { createTool } from "../src/tools/index.js";

describe("Phase 6: Telemetry & Production Hardening", () => {
  describe("Cost Estimation Engine", () => {
    it("should correctly compute USD cost for standard known models", () => {
      const costGpt4o = calculateCost("gpt-4o", {
        prompt_tokens: 1000,
        completion_tokens: 1000,
      });
      assert.strictEqual(costGpt4o.promptCostUsd, 0.0025);
      assert.strictEqual(costGpt4o.completionCostUsd, 0.01);
      assert.strictEqual(costGpt4o.totalCostUsd, 0.0125);

      const costDeepSeek = calculateCost("deepseek-r1", {
        prompt_tokens: 2000,
        completion_tokens: 1000,
      });
      assert.strictEqual(costDeepSeek.promptCostUsd, 0.0011);
      assert.strictEqual(costDeepSeek.completionCostUsd, 0.00219);
    });

    it("should allow dynamic registration and pricing overrides", () => {
      registerModelPricing("my-custom-endpoint", 0.005, 0.02);
      const pricing = getModelPricing("my-custom-endpoint");
      assert.strictEqual(pricing.promptPricePer1k, 0.005);
      assert.strictEqual(pricing.completionPricePer1k, 0.02);

      const cost = calculateCost("my-custom-endpoint", {
        prompt_tokens: 2000,
        completion_tokens: 500,
      });
      assert.strictEqual(cost.totalCostUsd, 0.02);
    });

    it("should default to zero cost for local/ollama models", () => {
      const cost = calculateCost("ollama/llama3", {
        prompt_tokens: 5000,
        completion_tokens: 2000,
      });
      assert.strictEqual(cost.totalCostUsd, 0);
    });
  });

  describe("Telemetry Providers", () => {
    it("should run NoopTelemetry without errors", async () => {
      const noop = new NoopTelemetry();
      const span = noop.startSpan("test.span");
      span.setAttribute("key", "value");
      span.setStatus("ok");
      span.end();

      const metrics = noop.getMetrics();
      assert.strictEqual(metrics.runCount, 0);
    });

    it("should collect spans and aggregate metrics in InMemoryTelemetry", async () => {
      const telemetry = new InMemoryTelemetry();

      const rootSpan = telemetry.startSpan("agent.run");
      const stepSpan = telemetry.startSpan("agent.step", { parentContext: rootSpan.context });
      const llmSpan = telemetry.startSpan("llm.generate", { parentContext: stepSpan.context });

      llmSpan.setAttributes({
        "llm.prompt_tokens": 1000,
        "llm.completion_tokens": 500,
        "llm.estimated_cost_usd": 0.005,
      });
      llmSpan.end();

      const toolSpan = telemetry.startSpan("tool.execute", { parentContext: stepSpan.context });
      toolSpan.end();

      stepSpan.end();
      rootSpan.end();

      const metrics = telemetry.getMetrics();
      assert.strictEqual(metrics.runCount, 1);
      assert.strictEqual(metrics.stepCount, 1);
      assert.strictEqual(metrics.llmCallCount, 1);
      assert.strictEqual(metrics.toolCallCount, 1);
      assert.strictEqual(metrics.totalPromptTokens, 1000);
      assert.strictEqual(metrics.totalCompletionTokens, 500);
      assert.strictEqual(metrics.totalEstimatedCostUsd, 0.005);
    });

    it("should initialize OpenTelemetryTracer and fall back gracefully if OTel is missing", () => {
      const otel = createTelemetry({ serviceName: "test-service" });
      assert.strictEqual(otel.name, "opentelemetry");

      const span = otel.startSpan("test.span");
      assert.ok(span.context.traceId);
      span.setAttribute("env", "test");
      span.end();
    });
  });

  describe("Agent Runtime Integration", () => {
    it("should emit telemetry spans and populate cost/duration in AgentRunResult", async () => {
      const telemetry = new InMemoryTelemetry();

      const echoTool = createTool({
        name: "echo",
        description: "Echoes input back",
        parameters: z.object({ text: z.string() }),
        execute: async ({ text }) => `Echo: ${text}`,
      });

      const provider = new MockLLMProvider([
        {
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                id: "call_echo_1",
                type: "function",
                function: {
                  name: "echo",
                  arguments: JSON.stringify({ text: "Hello World" }),
                },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
        {
          message: {
            role: "assistant",
            content: "Finished echo.",
          },
          finish_reason: "stop",
        },
      ]);

      const agent = createAgent({
        name: "HardenedAgent",
        provider,
        tools: [echoTool],
        telemetry,
      });

      const result = await agent.run("Run echo test");

      assert.strictEqual(result.status, "completed");
      assert.strictEqual(result.text, "Finished echo.");
      assert.ok(typeof result.usage.estimatedCostUsd === "number");
      assert.ok(typeof result.usage.totalDurationMs === "number");

      const metrics = telemetry.getMetrics();
      assert.strictEqual(metrics.runCount, 1);
      assert.strictEqual(metrics.llmCallCount, 2);
      assert.strictEqual(metrics.toolCallCount, 1);
    });
  });
});
