# Nexmon SDK

> **Production-Grade, Zero-Hard-Dependency TypeScript AI Agent Runtime.**

[![npm version](https://img.shields.io/npm/v/nexmon.svg)](https://www.npmjs.com/package/nexmon)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-blue.svg)](https://www.typescriptlang.org/)

`nexmon` is a lightweight, high-performance, production-grade TypeScript AI Agent SDK. It provides zero-hard-dependency core agent execution loops, immutable event-sourcing, declarative tool governance, human-in-the-loop (HITL) pause/resume workflows, tiered memory, Model Context Protocol (MCP) client/server bi-directional integration, multi-agent swarm/DAG workflows, enterprise security guardrails, built-in standard tools, and native OpenTelemetry tracing with token cost calculation.

---

## Project Scaffolding CLI & Web Studio

Scaffold a complete, production-ready TypeScript agent project in seconds using either the interactive Web Studio or the headless CLI generator.

### Interactive Web Studio (GUI)
Launch a local visual builder at `http://localhost:3456` to select modules, configure providers, test custom Zod tools, and preview generated project files:

```bash
# Launch interactive Web Studio
npx nexmon
```

### Non-UI Direct CLI Generator (Headless)
Scaffold a default Nexmon agent project instantly via terminal without opening a browser:

```bash
# Direct CLI project creation
npx nexmon create my-agent-app

# Non-interactive CLI with defaults
npx nexmon init --yes

# Headless mode
npx nexmon init --no-web my-agent-app

# Using Bun / bunx
bunx nexmon create my-agent-app
```

---

## Features

- **Zero-Hard-Dependency Core** — Runs natively across Node.js, Bun, Deno, and Edge runtimes. Storage (SQLite), Vector database, and OpenTelemetry are optional pluggable modules.
- **Universal LLM Provider Abstraction** — Universal OpenAI-compatible adapter (`Provider`) supporting custom `baseUrl`, `apiKey`, custom headers, and streaming across OpenAI, DeepSeek, OpenRouter, Mistral, Groq, Azure OpenAI, Ollama, and vLLM.
- **Multi-Agent Orchestration & Workflow Engines** —
  - **`AgentSwarm`**: Dynamic peer-to-peer agent handoffs (`transfer_to_<agent>`), loop limits, context forwarding, and event sourcing.
  - **`AgentWorkflow`**: Directed Acyclic Graph (DAG) execution engine supporting function/agent nodes, static/conditional router edges, shared state accumulator (`WorkflowState`), and boundary routing (`END_NODE`).
  - **`AgentConsensus`**: Worker-Reviewer feedback loops (`runDebate`) and parallel majority voting aggregation (`runMajorityVoting`).
- **Enterprise Security, Guardrails & Sandboxing** —
  - **`PIIRedactor`**: Redacts API keys (`sk-...`, `ghp_`, `Bearer`), credit cards, SSNs, and emails from strings and recursive JSON objects.
  - **`SecurityGuardrail`**: Scans input prompts for jailbreak/injection attacks ("ignore previous instructions", "DAN mode") and redacts secrets from LLM outputs.
  - **`createScopedTool`**: Dynamic RBAC context (`roles`, `scopes`) authorization enforced against caller `SecurityContext`.
  - **`LocalSubprocessSandbox`**: Isolated child process execution engine with timeout (`timeoutMs`), output buffer limits, and environment variable sanitization.
- **Model Context Protocol (MCP) Bi-directional Integration** —
  - **MCP Client**: Dynamic tool discovery, schema translation, and governance mapping over stdio and HTTP/SSE transports.
  - **MCP Server Exporter (`MCPServer` & `exportAgentAsMCPServer`)**: Export any Nexmon Agent or tool collection as a JSON-RPC 2.0 MCP Server (stdio & SSE) so external platforms like Claude Desktop or Cursor can invoke Nexmon agents as native MCP tools.
- **Standard Built-in Tool Library** —
  - **`httpFetchTool`**: Live HTTP GET/POST web scraper with HTML-to-text Markdown sanitization.
  - **`fileSystemTools` (`readFileTool`, `writeFileTool`, `listDirectoryTool`)**: Line-filtered file reading, file creation, and directory listing.
  - **`codeInterpreterTool`**: Isolated JavaScript/TypeScript code evaluator with console log capture.
  - **`sqlQueryTool`**: Universal SQL adapter.
- **Superior Developer Experience** —
  - **Structured Output Auto-Repair**: Provide a Zod `responseSchema` and the engine automatically forces the LLM to return valid JSON, looping internally to self-heal schema validation errors.
  - **Real-time Streaming**: Opt-in to `stream: true` to receive `text_streamed` and `tool_call_streamed` events for low-latency UIs.
  - **Network Resilience**: Built-in exponential backoff `maxRetries` and `timeoutMs` to gracefully handle transient provider outages.
- **Event-Sourced Resilience & Time-Travel Replay** — Every LLM step, tool invocation, and human approval produces immutable `AgentEvent`s. Reconstruct state or resume agent execution seamlessly after process restarts (`resumeFromStore`).
- **Declarative Tool Governance & HITL Interrupts** — Declare tool risk levels (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), enforce dynamic approval rules (`requiresApproval`), safely pause execution for human authorization, and automatically self-heal parameter validation errors.
- **Tiered Memory System** — Context window truncation & compaction with system prompt preservation (`WorkingMemory`), namespace-isolated key-value store with TTL (`ShortTermMemory`), and vector-backed episodic memory (`remember` & `recall`).
- **OpenTelemetry & Token Cost Auditing** — Hierarchical span tracing (`agent.run`, `agent.step`, `llm.generate`, `tool.execute`), parent-child trace propagation across subagent fleets, OTLP environment variable auto-detection, and real-time USD token cost calculation (`calculateCost`).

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
import { createAgent, Provider, defineTool } from "nexmon";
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

// 2. Create and run the Agent (using shorthand model or explicit Provider)
const agent = createAgent({
  name: "WeatherAssistant",
  model: "gpt-4o-mini", // String shorthand (or pass provider: new Provider({...}))
  instructions: "You are a helpful assistant. Use tools when needed.",
  tools: [getWeatherTool],
});

const result = await agent.run("What is the weather in San Francisco?");
console.log("Response:", result.text);
console.log("Tokens Used:", result.usage.total_tokens);
console.log("Estimated Cost:", `$${result.usage.estimatedCostUsd} USD`);
```

---

## Environment Variables Configuration

When consuming `nexmon` in your application, environment variables can be set in your application environment or passed programmatically to constructor options:

| Environment Variable | Description | Default Fallback |
| :--- | :--- | :--- |
| `NEXMON_API_KEY` | API Key for LLM Provider (OpenAI, DeepSeek, OpenRouter, Mistral, etc.) | Optional if passed in `Provider` options |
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
- `examples/09-swarm-handoff.ts` — Multi-agent peer-to-peer swarm handoffs.
- `examples/10-workflow-dag.ts` — Directed Acyclic Graph (DAG) workflow routing & consensus loops.
- `examples/11-security-guardrails.ts` — PII redaction, prompt injection protection, RBAC, and subprocess sandboxing.
- `examples/12-mcp-server-export.ts` — Exporting a Nexmon agent as an MCP Server over JSON-RPC.
- `examples/13-standard-tools.ts` — Built-in HTTP fetch scraper, file system I/O, and code interpreter tools.
- `examples/15-structured-output.ts` — Zod schema validation with automatic retry and repair loops for JSON outputs.
- `examples/16-streaming-agent.ts` — Real-time event streaming for text chunks and tool calls.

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
npm test          # Run full test suite (67 unit tests across 27 suites)
```

---

## License

[MIT](LICENSE) © Nexmon Team
