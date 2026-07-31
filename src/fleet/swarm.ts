import { z } from "zod";
import { type Agent, createAgent } from "../core/agent.js";
import type { AgentEvent } from "../events/types.js";
import type { LLMUsage } from "../providers/base.js";
import { defineTool } from "../tools/tool.js";
import type { SwarmRunOptions, SwarmRunResult } from "./types.js";

/**
 * AgentSwarm orchestrates dynamic peer-to-peer handoffs between autonomous agents.
 */
export class AgentSwarm {
  private agents: Map<string, Agent> = new Map();

  constructor(agents: Agent[]) {
    for (const agent of agents) {
      const name = agent.config.name;
      if (!name) {
        throw new Error("All agents in a Swarm must have a non-empty name.");
      }
      this.agents.set(name, agent);
    }
  }

  /**
   * Run the swarm starting with an initial agent or the first registered agent.
   */
  async run(task: string, options: SwarmRunOptions = {}): Promise<SwarmRunResult> {
    const maxHandoffs = options.maxHandoffs ?? 10;
    const sharedContext: Record<string, unknown> = { ...options.sharedContext };
    const events: AgentEvent[] = [];
    const totalUsage: LLMUsage = {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    let activeAgentName = options.initialAgent?.config.name || Array.from(this.agents.keys())[0];
    if (!activeAgentName || !this.agents.has(activeAgentName)) {
      throw new Error(`Initial agent '${activeAgentName}' is not registered in this swarm.`);
    }

    let handoffCount = 0;
    let currentInput = task;
    let finalOutput = "";

    while (handoffCount <= maxHandoffs) {
      const activeAgent = this.agents.get(activeAgentName);
      if (!activeAgent) {
        throw new Error(`Agent '${activeAgentName}' not found in swarm during execution.`);
      }

      let pendingHandoff: {
        targetAgentName: string;
        reason?: string;
        data?: Record<string, unknown>;
      } | null = null;

      // Dynamically attach handoff tools for all OTHER agents in the swarm
      const handoffTools = Array.from(this.agents.entries())
        .filter(([name]) => name !== activeAgentName)
        .map(([targetName, targetAgent]) => {
          const sanitizedTargetName = targetName.toLowerCase().replace(/[^a-z0-9_]/g, "_");
          const targetDesc = targetAgent.config.instructions
            ? targetAgent.config.instructions.slice(0, 100)
            : targetName;
          return defineTool({
            name: `transfer_to_${sanitizedTargetName}`,
            description: `Transfer execution and control to the '${targetName}' agent. Description: ${targetDesc}...`,
            parameters: z.object({
              reason: z.string().describe("Reason for transferring control to this agent"),
              contextData: z
                .record(z.unknown())
                .optional()
                .describe("Additional structured context to pass forward"),
            }),
            execute: async ({ reason, contextData }) => {
              pendingHandoff = {
                targetAgentName: targetName,
                reason,
                data: contextData,
              };
              return `Successfully requested transfer to '${targetName}'. Reason: ${reason}`;
            },
          });
        });

      // Clone agent with handoff tools injected
      const agentWithTools = createAgent({
        ...activeAgent.config,
        tools: [...(activeAgent.config.tools || []), ...handoffTools],
      });

      // Prepare execution prompt, appending active sharedContext if present
      let promptWithContext = currentInput;
      if (Object.keys(sharedContext).length > 0) {
        promptWithContext += `\n\n[Shared Swarm Context]: ${JSON.stringify(sharedContext)}`;
      }

      const runResult = await agentWithTools.run({ prompt: promptWithContext });

      // Aggregate usage
      if (runResult.usage) {
        totalUsage.prompt_tokens =
          (totalUsage.prompt_tokens || 0) + (runResult.usage.prompt_tokens || 0);
        totalUsage.completion_tokens =
          (totalUsage.completion_tokens || 0) + (runResult.usage.completion_tokens || 0);
        totalUsage.total_tokens =
          (totalUsage.total_tokens || 0) + (runResult.usage.total_tokens || 0);
      }

      finalOutput = runResult.text;

      // Check if a handoff tool was executed during this run
      if (pendingHandoff) {
        handoffCount++;
        const handoffInfo: {
          targetAgentName: string;
          reason?: string;
          data?: Record<string, unknown>;
        } = pendingHandoff;
        if (handoffInfo.data) {
          Object.assign(sharedContext, handoffInfo.data);
        }

        // Emit synthetic step completed event for swarm handoff
        const handoffEvent: AgentEvent = {
          id: `evt_swarm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          runId: runResult.runId,
          timestamp: Date.now(),
          sequence: events.length + 1,
          stepNumber: handoffCount,
          type: "step_completed",
          payload: {},
        };
        events.push(handoffEvent);

        // Update active agent and prompt for next handoff step
        currentInput = `Task transfer from ${activeAgentName}.\nReason: ${handoffInfo.reason || "Delegation"}\nPrevious Output: ${finalOutput}`;
        activeAgentName = handoffInfo.targetAgentName;

        if (handoffCount > maxHandoffs) {
          finalOutput += `\n[Swarm Notice]: Maximum handoff limit (${maxHandoffs}) reached. Terminating swarm execution.`;
          break;
        }
      } else {
        // No handoff requested -> Swarm task completed!
        const completeEvent: AgentEvent = {
          id: `evt_swarm_end_${Date.now()}`,
          runId: runResult.runId,
          timestamp: Date.now(),
          sequence: events.length + 1,
          type: "run_completed",
          payload: {
            finalText: finalOutput,
            status: "completed",
          },
        };
        events.push(completeEvent);
        break;
      }
    }

    return {
      finalOutput,
      activeAgentName,
      handoffCount,
      totalUsage,
      events,
      sharedContext,
    };
  }
}
