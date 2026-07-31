import type { LLMUsage } from "../providers/base.js";
import type {
  DebateOptions,
  DebateResult,
  MajorityVotingOptions,
  MajorityVotingResult,
} from "./types.js";

/**
 * AgentConsensus provides multi-agent coordination topologies such as Worker-Reviewer debates and Majority Voting.
 */
export class AgentConsensus {
  /**
   * Runs an iterative feedback loop between a Worker agent and a Reviewer agent.
   */
  static async runDebate(options: DebateOptions): Promise<DebateResult> {
    const maxIterations = options.maxIterations ?? 3;
    const history: Array<{ round: number; workerOutput: string; reviewerOutput: string }> = [];
    const totalUsage: LLMUsage = {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    let currentWorkerPrompt = options.task;
    let approved = false;
    let finalOutput = "";

    const checkApprovalFn =
      options.checkApproval ||
      ((reviewerText: string) => {
        const lower = reviewerText.toLowerCase();
        return (
          lower.includes("approved") ||
          lower.includes("lgtm") ||
          lower.includes("looks good") ||
          lower.includes("pass")
        );
      });

    for (let round = 1; round <= maxIterations; round++) {
      // 1. Worker generates output
      const workerResult = await options.worker.run({ prompt: currentWorkerPrompt });
      const workerOutput = workerResult.text;
      finalOutput = workerOutput;

      if (workerResult.usage) {
        totalUsage.prompt_tokens =
          (totalUsage.prompt_tokens || 0) + (workerResult.usage.prompt_tokens || 0);
        totalUsage.completion_tokens =
          (totalUsage.completion_tokens || 0) + (workerResult.usage.completion_tokens || 0);
        totalUsage.total_tokens =
          (totalUsage.total_tokens || 0) + (workerResult.usage.total_tokens || 0);
      }

      // 2. Reviewer inspects worker output
      const reviewerPrompt = `Original Task: ${options.task}\n\nWorker Solution (Round ${round}):\n${workerOutput}\n\nPlease review the solution. If acceptable, say "APPROVED". Otherwise, provide actionable feedback for improvement.`;
      const reviewerResult = await options.reviewer.run({ prompt: reviewerPrompt });
      const reviewerOutput = reviewerResult.text;

      if (reviewerResult.usage) {
        totalUsage.prompt_tokens =
          (totalUsage.prompt_tokens || 0) + (reviewerResult.usage.prompt_tokens || 0);
        totalUsage.completion_tokens =
          (totalUsage.completion_tokens || 0) + (reviewerResult.usage.completion_tokens || 0);
        totalUsage.total_tokens =
          (totalUsage.total_tokens || 0) + (reviewerResult.usage.total_tokens || 0);
      }

      history.push({ round, workerOutput, reviewerOutput });

      // 3. Check approval
      if (await checkApprovalFn(reviewerOutput)) {
        approved = true;
        break;
      }

      // 4. Update prompt for next round
      currentWorkerPrompt = `Original Task: ${options.task}\n\nYour previous submission (Round ${round}):\n${workerOutput}\n\nReviewer Feedback:\n${reviewerOutput}\n\nPlease revise your solution addressing the reviewer's feedback.`;
    }

    return {
      approved,
      iterations: history.length,
      finalOutput,
      history,
      totalUsage,
    };
  }

  /**
   * Runs multiple agents in parallel on the same prompt and uses a synthesizer agent to aggregate consensus.
   */
  static async runMajorityVoting(options: MajorityVotingOptions): Promise<MajorityVotingResult> {
    if (!options.agents || options.agents.length === 0) {
      throw new Error("Majority voting requires at least 1 agent in the fleet.");
    }

    const totalUsage: LLMUsage = {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    // Run all agents concurrently
    const agentPromises = options.agents.map(async (agent, idx) => {
      const name = agent.config.name || `Agent_${idx + 1}`;
      const res = await agent.run({ prompt: options.prompt });
      return { agentName: name, result: res };
    });

    const results = await Promise.all(agentPromises);
    const individualOutputs = results.map((r) => {
      if (r.result.usage) {
        totalUsage.prompt_tokens =
          (totalUsage.prompt_tokens || 0) + (r.result.usage.prompt_tokens || 0);
        totalUsage.completion_tokens =
          (totalUsage.completion_tokens || 0) + (r.result.usage.completion_tokens || 0);
        totalUsage.total_tokens =
          (totalUsage.total_tokens || 0) + (r.result.usage.total_tokens || 0);
      }
      return {
        agentName: r.agentName,
        output: r.result.text,
      };
    });

    // Synthesize outputs
    const synthesizer = options.synthesizer || options.agents[0];
    const synthPrompt =
      `Original User Task: ${options.prompt}\n\nResponses from ${individualOutputs.length} diverse agents:\n` +
      individualOutputs
        .map((item, idx) => `--- Agent ${idx + 1} (${item.agentName}) ---\n${item.output}`)
        .join("\n\n") +
      `\n\nEvaluate all agent responses above, synthesize the most accurate consensus, and output the final synthesized response.`;

    const synthResult = await synthesizer.run({ prompt: synthPrompt });
    if (synthResult.usage) {
      totalUsage.prompt_tokens =
        (totalUsage.prompt_tokens || 0) + (synthResult.usage.prompt_tokens || 0);
      totalUsage.completion_tokens =
        (totalUsage.completion_tokens || 0) + (synthResult.usage.completion_tokens || 0);
      totalUsage.total_tokens =
        (totalUsage.total_tokens || 0) + (synthResult.usage.total_tokens || 0);
    }

    return {
      finalOutput: synthResult.text,
      individualOutputs,
      totalUsage,
    };
  }
}
