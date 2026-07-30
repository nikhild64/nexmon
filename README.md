# Nexmon SDK

> **Production-Grade, Zero-Hard-Dependency TypeScript AI Agent Runtime.**

[![npm version](https://img.shields.io/npm/v/nexmon.svg)](https://www.npmjs.com/package/nexmon)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-blue.svg)](https://www.typescriptlang.org/)

`nexmon` is a lightweight, high-performance, production-grade TypeScript AI Agent SDK. It provides zero-hard-dependency core agent execution loops, immutable event-sourcing, declarative tool governance, human-in-the-loop (HITL) pause/resume workflows, tiered memory, Model Context Protocol (MCP) integrations, subagent fleets, and native OpenTelemetry tracing with token cost calculation.

---

## Features

- ⚡ **Zero-Hard-Dependency Core** — Runs natively across Node.js, Bun, Deno, and Edge runtimes. Storage (SQLite), Vector database, and OpenTelemetry are optional pluggable modules.
- 🎯 **Universal LLM Provider Abstraction** — Universal OpenAI-compatible adapter (`OpenAICompatibleProvider`) supporting custom `baseUrl`, `apiKey`, custom headers, and streaming across OpenAI, DeepSeek, OpenRouter, Mistral, Groq, Azure OpenAI, Ollama, and vLLM.
- 📜 **Event-Sourced Resilience & Time-Travel Replay** — Every LLM step, tool invocation, and human approval produces immutable `AgentEvent`s. Reconstruct state or resume agent execution seamlessly after process restarts (`resumeFromStore`).
- 🛡️ **Declarative Tool Governance & HITL Interrupts** — Declare tool risk levels (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), enforce dynamic approval rules (`requiresApproval`), safely pause execution for human authorization, and automatically self-heal parameter validation errors.
- 🧠 **Tiered Memory System** — Context window truncation & compaction with system prompt preservation (`WorkingMemory`), namespace-isolated key-value store with TTL (`ShortTermMemory`), and vector-backed episodic memory (`remember` & `recall`).
- 🔌 **Model Context Protocol (MCP)** — Native JSON-RPC 2.0 MCP Client supporting stdio and HTTP/SSE transports, dynamic tool discovery, schema translation, and governance mapping.
- 🐝 **Subagent Fleet Orchestration** — Parent-child subagent delegation (`SubagentDelegationBridge`) with isolated context windows, dynamic tool wrapping, depth limit enforcement, and parallel fleet execution (`AgentFleet.runParallel`).
- 📊 **OpenTelemetry & Token Cost Auditing** — Hierarchical span tracing (`agent.run`, `agent.step`, `llm.generate`, `tool.execute`), parent-child trace propagation across subagent fleets, OTLP environment variable auto-detection, and real-time USD token cost calculation (`calculateCost`).

---

## Installation

```bash
npm install nexmon zod
```

Or using Bun / pnpm / Yarn:

```bash
bun add nexmon zod
```

---

## Quick Start

```typescript
import { createAgent, OpenAICompatibleProvider, defineTool } from "nexmon";
import { z } from "zod";

// 1. Define a tool with Zod schema validation
const getWeatherTool = defineTool({
  name: "get_weather",
  description: "Fetches current weather for a city",
  parameters: z.object({
    city: z.string().describe("City name"),
  }),
  execute: async ({ city }) => {
    return `Weather in ${city}: 72°F and Sunny.`;
  },
});

// 2. Initialize the LLM Provider
const provider = new OpenAICompatibleProvider({
  model: "gpt-4o-mini",
  // apiKey defaults to process.env.NEXMON_API_KEY
  // baseUrl defaults to process.env.NEXMON_BASE_URL (https://api.openai.com/v1)
});

// 3. Create and run the Agent
const agent = createAgent({
  name: "WeatherAssistant",
  instructions: "You are a helpful assistant. Use tools when needed.",
  provider,
  tools: [getWeatherTool],
});

const result = await agent.run("What is the weather in San Francisco?");
console.log("Response:", result.text);
console.log("Tokens Used:", result.usage.total_tokens);
console.log("Estimated Cost:", `$${result.usage.estimatedCostUsd} USD`);
```

---

## Environment Variables Configuration

When consuming `nexmon` in your application, environment variables can be set in your application environment or passed programmatically to constructor options. `nexmon` automatically loads and checks standard environment variables:

| Environment Variable | Description | Default Fallback |
| :--- | :--- | :--- |
| `NEXMON_API_KEY` | API Key for LLM Provider (OpenAI, DeepSeek, OpenRouter, Mistral, etc.) | Optional if passed in `OpenAICompatibleProvider` options |
| `NEXMON_BASE_URL` | Base URL for OpenAI-compatible endpoint | `https://api.openai.com/v1` |
| `NEXMON_MODEL` | Default model identifier | `gpt-4o-mini` |
| `OTEL_SERVICE_NAME` / `NEXMON_SERVICE_NAME` | OpenTelemetry Service Name | `nexmon-agent` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` / `NEXMON_OTLP_ENDPOINT` | OTLP Collector Endpoint URL | `http://localhost:4318/v1/traces` |
| `OTEL_TRACES_EXPORTER` | Traces Exporter Mechanism | `otlp` |
| `NEXMON_SQLITE_PATH` | Filepath for SQLite Event Store | `:memory:` |

---

## Runnable Examples

The `examples/` directory contains complete, runnable scripts demonstrating SDK capabilities:

- `examples/01-basic-agent.ts` — Basic agent run & tool execution.
- `examples/02-custom-baseurl.ts` — Connecting custom LLM endpoints (Ollama, DeepSeek, OpenRouter).
- `examples/03-governed-tool.ts` — Human-in-the-loop (HITL) governance and approval interrupts.
- `examples/04-time-travel-replay.ts` — Immutable event sourcing, state reduction, and process crash recovery.
- `examples/05-tiered-memory.ts` — Context window management, short-term TTL memory, and episodic vector search.
- `examples/06-subagent-fleet.ts` — MCP client tool discovery and subagent fleet parallel execution.
- `examples/07-opentelemetry-hardening.ts` — OpenTelemetry span export, cost calculation, and token logging.
- `examples/08-real-life-autonomous-agent.ts` — Full enterprise real-world autonomous agent utilizing live HTTP fetch, disk file I/O, HITL governance, tiered memory, event-sourced state reduction, subagent delegation, and OpenTelemetry auditing without mocks.


To run any example locally:

```bash
npx tsx examples/01-basic-agent.ts
```

---

## Verification & Testing

To run full TypeScript typechecks, linting, build, and unit test suites:

```bash
npm run typecheck # TypeScript compiler check
npm run lint      # Biome linter check
npm run build     # Compile TypeScript to ./dist
npm test          # Run full test suite (36 tests)
```

---

## License

[MIT](LICENSE) © Nexmon Team
