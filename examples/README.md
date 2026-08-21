# Nexmon Examples Suite

This directory contains runnable TypeScript examples demonstrating every capability of the Nexmon SDK step-by-step.

## How to Run Examples

Using Bun:
```bash
bun run examples/01-basic-agent.ts
```

Using Node + tsx:
```bash
npx tsx examples/01-basic-agent.ts
```

## Example Catalog

- `01-basic-agent.ts` - Basic agent with custom tool execution.
- `02-custom-baseurl.ts` - Agent configured with custom LLM `baseUrl` (Ollama, OpenRouter, vLLM).
- `03-governed-tool.ts` - Tool risk levels and Human-In-The-Loop (HITL) approval prompts.
- `04-time-travel-replay.ts` - Event sourcing checkpointing and execution replay.
- `05-tiered-memory.ts` - Context token budgeting and session memory.
- `06-subagent-fleet.ts` - Multi-agent delegation.
- `24-neo4j-graph-agent.ts` - Chat-driven Neo4j graph database creation with the `cypher_query` + `graph_schema` tools.
