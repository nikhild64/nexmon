import { z } from "zod";
import type { Agent } from "../core/agent.js";
import { RiskLevel } from "../tools/governance.js";
import type { Tool, ToolContext } from "../tools/types.js";
import { SubagentDelegationBridge } from "./delegation.js";
import type { SubagentToolOptions } from "./types.js";

const subagentTaskSchema = z.object({
  task: z
    .string()
    .describe("Detailed sub-task instructions to delegate to this specialized subagent."),
});

/**
 * Wraps a child agent into a native Nexmon Tool interface callable by parent LLMs.
 */
export function createDelegationTool(childAgent: Agent, options: SubagentToolOptions = {}): Tool {
  const name =
    options.name ||
    `delegate_to_${(childAgent.config.name || "subagent").toLowerCase().replace(/[^a-z0-9_]/g, "_")}`;
  const description =
    options.description ||
    `Delegates complex sub-tasks to the specialized subagent '${childAgent.config.name || "Subagent"}'. System instructions: ${childAgent.config.instructions || "Specialized assistant"}`;

  return {
    name,
    description,
    parameters: subagentTaskSchema,
    riskLevel: options.riskLevel || RiskLevel.LOW,
    requiresApproval: options.requiresApproval,
    execute: async (input: { task: string }, context?: ToolContext) => {
      const delegationResult = await SubagentDelegationBridge.delegate({
        agent: childAgent,
        input: input.task,
      });

      if (delegationResult.status === "failed") {
        throw new Error(`Subagent '${childAgent.config.name}' failed: ${delegationResult.output}`);
      }

      return delegationResult.output;
    },
  };
}
