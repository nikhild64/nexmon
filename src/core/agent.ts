import type { ApprovalDecision } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";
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

  async resume(
    pausedResult: AgentRunResult,
    decision: ApprovalDecision,
    options: AgentRunOptions = {},
  ): Promise<AgentRunResult> {
    if (pausedResult.status !== "paused" || !pausedResult.pendingApproval) {
      throw new Error(
        "Cannot resume an agent run that is not in 'paused' status with a pending approval.",
      );
    }

    const approval = pausedResult.pendingApproval;
    const messages = [...pausedResult.messages];

    const lastMsg = messages[messages.length - 1];
    let toolCallId = `call_${Date.now()}`;
    if (lastMsg && lastMsg.role === "assistant" && lastMsg.tool_calls) {
      const match = lastMsg.tool_calls.find((tc) => tc.function.name === approval.toolName);
      if (match) toolCallId = match.id;
    }

    if (decision.approved) {
      const tool = (this.config.tools || []).find((t: Tool) => t.name === approval.toolName);
      if (!tool) {
        messages.push({
          role: "tool",
          name: approval.toolName,
          tool_call_id: toolCallId,
          content: `Tool Error: Tool '${approval.toolName}' not found during resume.`,
        });
      } else {
        try {
          const result = await tool.execute(approval.input, approval.context);
          const contentString = typeof result === "string" ? result : JSON.stringify(result);
          messages.push({
            role: "tool",
            name: approval.toolName,
            tool_call_id: toolCallId,
            content: contentString,
          });
        } catch (execErr) {
          messages.push({
            role: "tool",
            name: approval.toolName,
            tool_call_id: toolCallId,
            content: `Tool Execution Error: ${execErr instanceof Error ? execErr.message : String(execErr)}`,
          });
        }
      }
    } else {
      const rejectionFeedback = decision.humanFeedback
        ? `Tool call '${approval.toolName}' was REJECTED by human approval policy. Human feedback: ${decision.humanFeedback}`
        : `Tool call '${approval.toolName}' was REJECTED by human approval policy. Reason: ${decision.reason || "Approval denied by user."}`;

      messages.push({
        role: "tool",
        name: approval.toolName,
        tool_call_id: toolCallId,
        content: rejectionFeedback,
      });
    }

    return runAgentExecutionLoop(this.config, {
      ...options,
      messages,
    });
  }
}

export function createAgent(config: AgentConfig): Agent {
  return new Agent(config);
}
