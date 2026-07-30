import { runAgentExecutionLoop } from "./engine.js";
import type { AgentConfig, AgentRunOptions, AgentRunResult } from "./types.js";

export class Agent {
  public readonly config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
  }

  async run(options: AgentRunOptions | string): Promise<AgentRunResult> {
    const runOptions: AgentRunOptions = typeof options === "string" ? { prompt: options } : options;
    return runAgentExecutionLoop(this.config, runOptions);
  }
}

export function createAgent(config: AgentConfig): Agent {
  return new Agent(config);
}
