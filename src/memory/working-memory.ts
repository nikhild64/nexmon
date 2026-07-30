import type { LLMMessage } from "../providers/base.js";
import { HeuristicTokenEstimator } from "./token-estimator.js";
import type {
  CompactionStrategy,
  PrepareMessagesOptions,
  TokenEstimator,
  WorkingMemoryConfig,
} from "./types.js";

/**
 * Working Memory manages context window budgets, message truncation, and tool-call pair integrity.
 */
export class WorkingMemory {
  readonly maxContextTokens: number;
  readonly compactionStrategy: CompactionStrategy;
  readonly maxToolResultLength: number;
  readonly tokenEstimator: TokenEstimator;
  readonly preserveSystemPrompt: boolean;

  constructor(config: WorkingMemoryConfig = {}) {
    this.maxContextTokens = config.maxContextTokens ?? 4096;
    this.compactionStrategy = config.compactionStrategy ?? "sliding_window";
    this.maxToolResultLength = config.maxToolResultLength ?? 2000;
    this.tokenEstimator = config.tokenEstimator ?? new HeuristicTokenEstimator();
    this.preserveSystemPrompt = config.preserveSystemPrompt ?? true;
  }

  /**
   * Prepares and compacts messages to fit within token budget limits.
   */
  prepareMessages(options: PrepareMessagesOptions): LLMMessage[] {
    const { messages, instructions, maxTokens } = options;
    const targetBudget = maxTokens ?? this.maxContextTokens;

    // Step 1: Pre-process and truncate individual oversized tool results
    let processedMessages = this.truncateToolResults(messages);

    // Calculate current token usage
    const instructionTokens = instructions ? this.tokenEstimator.estimateTokens(instructions) : 0;
    const currentTokens =
      instructionTokens + this.tokenEstimator.estimateMessagesTokens(processedMessages);

    // If within budget, return processed messages directly
    if (currentTokens <= targetBudget) {
      return processedMessages;
    }

    // Step 2: Perform compaction if over budget
    switch (this.compactionStrategy) {
      case "truncate_tool_results":
        processedMessages = this.aggressivelyTruncateToolResults(processedMessages);
        break;
      case "summarize_oldest":
        processedMessages = this.summarizeOldest(
          processedMessages,
          targetBudget - instructionTokens,
        );
        break;
      default:
        processedMessages = this.slidingWindowCompaction(
          processedMessages,
          targetBudget - instructionTokens,
        );
        break;
    }

    return processedMessages;
  }

  /**
   * Truncates individual tool result message contents if they exceed maxToolResultLength.
   */
  private truncateToolResults(messages: LLMMessage[]): LLMMessage[] {
    return messages.map((msg) => {
      if (
        msg.role === "tool" &&
        typeof msg.content === "string" &&
        msg.content.length > this.maxToolResultLength
      ) {
        const head = msg.content.slice(0, Math.floor(this.maxToolResultLength * 0.6));
        const tail = msg.content.slice(-Math.floor(this.maxToolResultLength * 0.3));
        const omitted = msg.content.length - (head.length + tail.length);
        return {
          ...msg,
          content: `${head}\n... [Output truncated: ${omitted} characters omitted] ...\n${tail}`,
        };
      }
      return msg;
    });
  }

  /**
   * Aggressively shrinks tool outputs to minimal snippets when context is critically tight.
   */
  private aggressivelyTruncateToolResults(messages: LLMMessage[]): LLMMessage[] {
    const tightLimit = Math.min(500, Math.floor(this.maxToolResultLength / 4));
    return messages.map((msg) => {
      if (
        msg.role === "tool" &&
        typeof msg.content === "string" &&
        msg.content.length > tightLimit
      ) {
        const snippet = msg.content.slice(0, tightLimit);
        return {
          ...msg,
          content: `${snippet}\n... [Tool result truncated to fit token budget]`,
        };
      }
      return msg;
    });
  }

  /**
   * Compacts conversation turns into logical atomic blocks (preserving tool call/response pairs) using a sliding window.
   */
  private slidingWindowCompaction(messages: LLMMessage[], budgetTokens: number): LLMMessage[] {
    if (messages.length === 0) return [];

    // Separate system messages if configured to preserve them
    const systemMessages: LLMMessage[] = [];
    const nonSystemMessages: LLMMessage[] = [];

    for (const msg of messages) {
      if (this.preserveSystemPrompt && msg.role === "system") {
        systemMessages.push(msg);
      } else {
        nonSystemMessages.push(msg);
      }
    }

    // Group non-system messages into atomic blocks (Tool Call Blocks)
    const blocks = this.groupIntoAtomicBlocks(nonSystemMessages);

    // Keep blocks from the tail (most recent) moving backwards until budget is full
    const keptBlocks: LLMMessage[][] = [];
    let currentTokens = this.tokenEstimator.estimateMessagesTokens(systemMessages);

    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];
      const blockTokens = this.tokenEstimator.estimateMessagesTokens(block);

      if (currentTokens + blockTokens <= budgetTokens) {
        keptBlocks.unshift(block);
        currentTokens += blockTokens;
      } else {
        // Stop adding older blocks if budget is reached
        break;
      }
    }

    // If no blocks could fit due to an overly strict budget, keep at least the very last block
    if (keptBlocks.length === 0 && blocks.length > 0) {
      keptBlocks.push(blocks[blocks.length - 1]);
    }

    const result = [...systemMessages];
    for (const block of keptBlocks) {
      result.push(...block);
    }
    return result;
  }

  /**
   * Summarizes oldest turns by replacing trimmed non-system messages with a summary turn.
   */
  private summarizeOldest(messages: LLMMessage[], budgetTokens: number): LLMMessage[] {
    const systemMessages = messages.filter((m) => m.role === "system");
    const nonSystemMessages = messages.filter((m) => m.role !== "system");

    if (nonSystemMessages.length <= 2) {
      return messages;
    }

    // Split history: trim oldest half into summary note, keep recent half
    const cutIndex = Math.floor(nonSystemMessages.length / 2);
    const oldest = nonSystemMessages.slice(0, cutIndex);
    const recent = nonSystemMessages.slice(cutIndex);

    // Generate deterministic summary text for pruned messages
    const summaryLines = oldest
      .map((m) => {
        const text = m.content
          ? m.content.slice(0, 100)
          : m.tool_calls
            ? `Called ${m.tool_calls.map((t) => t.function.name).join(", ")}`
            : "";
        return `${m.role}: ${text}`;
      })
      .filter(Boolean);

    const summaryMessage: LLMMessage = {
      role: "user",
      content: `[Summary of earlier conversation steps:\n${summaryLines.join("\n")}]`,
    };

    const combined = [...systemMessages, summaryMessage, ...recent];
    return this.slidingWindowCompaction(combined, budgetTokens);
  }

  /**
   * Groups messages into atomic blocks to guarantee tool-call pair integrity.
   * An assistant message with tool_calls and all its following tool response messages are kept together.
   */
  private groupIntoAtomicBlocks(messages: LLMMessage[]): LLMMessage[][] {
    const blocks: LLMMessage[][] = [];
    let currentBlock: LLMMessage[] = [];
    const pendingToolCallIds = new Set<string>();

    for (const msg of messages) {
      if (msg.role === "assistant" && msg.tool_calls && msg.tool_calls.length > 0) {
        // If we were building a block with no pending tool calls, close it
        if (currentBlock.length > 0 && pendingToolCallIds.size === 0) {
          blocks.push(currentBlock);
          currentBlock = [];
        }

        currentBlock.push(msg);
        for (const tc of msg.tool_calls) {
          pendingToolCallIds.add(tc.id);
        }
      } else if (msg.role === "tool" && msg.tool_call_id) {
        currentBlock.push(msg);
        pendingToolCallIds.delete(msg.tool_call_id);

        // If all tool calls in current assistant block are resolved, close block
        if (pendingToolCallIds.size === 0) {
          blocks.push(currentBlock);
          currentBlock = [];
        }
      } else {
        // Regular user/assistant message without active tool call group
        if (pendingToolCallIds.size > 0) {
          // If we are waiting for tool responses, include message in current group
          currentBlock.push(msg);
        } else {
          if (currentBlock.length > 0) {
            blocks.push(currentBlock);
          }
          currentBlock = [msg];
          blocks.push(currentBlock);
          currentBlock = [];
        }
      }
    }

    if (currentBlock.length > 0) {
      blocks.push(currentBlock);
    }

    return blocks;
  }
}
