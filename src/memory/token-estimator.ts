import type { LLMMessage } from "../providers/base.js";
import type { TokenEstimator } from "./types.js";

/**
 * Fast, zero-dependency token count estimator based on standard ~4 chars/token heuristic.
 */
export class HeuristicTokenEstimator implements TokenEstimator {
  private readonly charsPerToken: number;

  constructor(charsPerToken = 4) {
    this.charsPerToken = charsPerToken;
  }

  estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.max(1, Math.ceil(text.length / this.charsPerToken));
  }

  estimateMessagesTokens(messages: LLMMessage[]): number {
    let total = 0;

    for (const msg of messages) {
      // Base overhead per message container format (role + structure)
      total += 4;

      if (msg.content) {
        total += this.estimateTokens(msg.content);
      }

      if (msg.name) {
        total += this.estimateTokens(msg.name);
      }

      if (msg.tool_call_id) {
        total += this.estimateTokens(msg.tool_call_id);
      }

      if (msg.tool_calls && Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          total += 4; // tool call structure overhead
          if (tc.function?.name) {
            total += this.estimateTokens(tc.function.name);
          }
          if (tc.function?.arguments) {
            total += this.estimateTokens(tc.function.arguments);
          }
        }
      }
    }

    return total;
  }
}
