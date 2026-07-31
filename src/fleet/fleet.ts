import type { LLMUsage } from "../providers/base.js";
import { delegate } from "./delegation.js";
import type { FleetRunOptions, FleetRunResult, FleetTask, FleetTaskResult } from "./types.js";

export async function runParallel(
  tasks: FleetTask[],
  options: FleetRunOptions = {},
): Promise<FleetRunResult> {
  const results: FleetTaskResult[] = [];
  const totalUsage: LLMUsage = {
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
  };
  let hasErrors = false;

  // Run tasks concurrently using Promise.all
  const taskPromises = tasks.map(async (task, index) => {
    const taskId = task.id || `task_${index + 1}`;
    try {
      const result = await delegate({
        agent: task.agent,
        input: task.input,
        parentRunId: options.parentRunId,
        maxDelegationDepth: options.maxDelegationDepth,
      });

      if (result.status === "failed") {
        hasErrors = true;
      }

      return {
        taskId,
        agentName: task.agent.config.name || `Subagent_${index + 1}`,
        result,
      };
    } catch (err) {
      hasErrors = true;
      const errMessage = err instanceof Error ? err.message : String(err);
      return {
        taskId,
        agentName: task.agent.config.name || `Subagent_${index + 1}`,
        result: {
          output: `Execution error: ${errMessage}`,
          status: "failed" as const,
          runId: `failed_${Date.now()}`,
          subagentName: task.agent.config.name || `Subagent_${index + 1}`,
          depth: 1,
        },
      };
    }
  });

  const resolved = await Promise.all(taskPromises);

  for (const taskRes of resolved) {
    results.push(taskRes);
    if (taskRes.result.usage) {
      totalUsage.prompt_tokens =
        (totalUsage.prompt_tokens || 0) + (taskRes.result.usage.prompt_tokens || 0);
      totalUsage.completion_tokens =
        (totalUsage.completion_tokens || 0) + (taskRes.result.usage.completion_tokens || 0);
      totalUsage.total_tokens =
        (totalUsage.total_tokens || 0) + (taskRes.result.usage.total_tokens || 0);
    }
  }

  return {
    results,
    totalUsage,
    hasErrors,
  };
}

/**
 * @deprecated Use the `runParallel` function directly instead.
 * Backward-compatible class wrapper for external consumers.
 */
export class AgentFleet {
  static async runParallel(
    tasks: FleetTask[],
    options: FleetRunOptions = {},
  ): Promise<FleetRunResult> {
    return runParallel(tasks, options);
  }
}
