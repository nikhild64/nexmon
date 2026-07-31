import type { AgentRunOptions } from "../core/types.js";
import type { DelegationOptions, DelegationResult } from "./types.js";

export async function delegate(options: DelegationOptions): Promise<DelegationResult> {
  const depth = options.depth ?? 1;
  const maxDepth = options.maxDelegationDepth ?? 3;

  if (depth > maxDepth) {
    throw new Error(
      `Max subagent delegation depth exceeded (current depth: ${depth}, max depth: ${maxDepth}).`,
    );
  }

  const childAgent = options.agent;
  const runOptions: AgentRunOptions =
    typeof options.input === "string" ? { prompt: options.input } : { ...options.input };

  const childResult = await childAgent.run(runOptions);

  const output =
    childResult.text ||
    (childResult.messages && childResult.messages.length > 0
      ? String(childResult.messages[childResult.messages.length - 1].content || "")
      : "");

  return {
    output,
    status: childResult.status,
    runId: childResult.runId,
    subagentName: childAgent.config.name || "ChildAgent",
    usage: childResult.usage,
    depth,
  };
}

/**
 * @deprecated Use the `delegate` function directly instead.
 * Backward-compatible class wrapper for external consumers.
 */
export class SubagentDelegationBridge {
  static async delegate(options: DelegationOptions): Promise<DelegationResult> {
    return delegate(options);
  }
}
