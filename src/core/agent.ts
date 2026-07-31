import { reconstructStateFromEvents } from "../events/reducer.js";
import type { ResumeFromStoreOptions } from "../events/types.js";
import { delegate as delegateToSubagent } from "../fleet/delegation.js";
import type { DelegationResult } from "../fleet/types.js";
import type { LLMMessage } from "../providers/base.js";
import { Provider } from "../providers/openai-compat.js";
import type { ApprovalDecision, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";
import { runAgentExecutionLoop } from "./engine.js";
import type { AgentConfig, AgentRunOptions, AgentRunResult } from "./types.js";

interface ApprovalResolution {
  toolCallId: string;
  message: LLMMessage;
  result?: unknown;
  error?: string;
}

export class Agent<TContext extends Record<string, unknown> = Record<string, unknown>> {
  public readonly config: AgentConfig<TContext>;
  private chatHistory: LLMMessage[] = [];

  constructor(config: AgentConfig<TContext>) {
    let provider = config.provider;
    if (!provider) {
      const model =
        config.model || config.providerOptions?.model || process.env.NEXMON_MODEL || "gpt-4o-mini";
      provider = new Provider({
        ...config.providerOptions,
        model,
      });
    }
    this.config = {
      ...config,
      provider,
    };
  }

  async run(options: AgentRunOptions<TContext> | string): Promise<AgentRunResult> {
    const runOptions: AgentRunOptions<TContext> =
      typeof options === "string" ? { prompt: options } : options;
    return runAgentExecutionLoop<TContext>(this.config, runOptions);
  }

  /**
   * Resolves an approval decision by executing the tool or creating rejection feedback.
   * Shared logic used by both resume() and resumeFromStore().
   */
  private async resolveApprovalDecision(
    approval: ApprovalRequest,
    decision: ApprovalDecision,
    messages: LLMMessage[],
  ): Promise<ApprovalResolution> {
    const lastMsg = messages[messages.length - 1];
    let toolCallId = `call_${Date.now()}`;
    if (lastMsg && lastMsg.role === "assistant" && lastMsg.tool_calls) {
      const match = lastMsg.tool_calls.find((tc) => tc.function.name === approval.toolName);
      if (match) toolCallId = match.id;
    }

    if (decision.approved) {
      const tool = (this.config.tools || []).find((t: Tool) => t.name === approval.toolName);
      if (!tool) {
        const errorMsg = `Tool Error: Tool '${approval.toolName}' not found during resume.`;
        return {
          toolCallId,
          message: {
            role: "tool",
            name: approval.toolName,
            tool_call_id: toolCallId,
            content: errorMsg,
          },
          error: errorMsg,
        };
      }
      try {
        const result = await tool.execute(approval.input, approval.context);
        const contentString = typeof result === "string" ? result : JSON.stringify(result);
        return {
          toolCallId,
          message: {
            role: "tool",
            name: approval.toolName,
            tool_call_id: toolCallId,
            content: contentString,
          },
          result,
        };
      } catch (execErr) {
        const execErrorMsg = `Tool Execution Error: ${execErr instanceof Error ? execErr.message : String(execErr)}`;
        return {
          toolCallId,
          message: {
            role: "tool",
            name: approval.toolName,
            tool_call_id: toolCallId,
            content: execErrorMsg,
          },
          error: execErrorMsg,
        };
      }
    } else {
      const rejectionFeedback = decision.humanFeedback
        ? `Tool call '${approval.toolName}' was REJECTED by human approval policy. Human feedback: ${decision.humanFeedback}`
        : `Tool call '${approval.toolName}' was REJECTED by human approval policy. Reason: ${decision.reason || "Approval denied by user."}`;
      return {
        toolCallId,
        message: {
          role: "tool",
          name: approval.toolName,
          tool_call_id: toolCallId,
          content: rejectionFeedback,
        },
        error: rejectionFeedback,
      };
    }
  }

  /**
   * Continuous conversational chat turn. Maintains conversation state across consecutive turns.
   */
  async chat(
    prompt: string,
    options: Omit<AgentRunOptions<TContext>, "prompt"> = {},
  ): Promise<AgentRunResult> {
    const result = await runAgentExecutionLoop<TContext>(this.config, {
      ...options,
      prompt,
      messages: [...this.chatHistory],
    });

    if (result.messages && result.messages.length > 0) {
      this.chatHistory = [...result.messages];
    }
    return result;
  }

  /**
   * Returns current active chat message history.
   */
  getChatHistory(): LLMMessage[] {
    return [...this.chatHistory];
  }

  /**
   * Resets and clears current active chat session history.
   */
  clearChat(): void {
    this.chatHistory = [];
  }

  /**
   * Launches an interactive CLI terminal chat session loop.
   */
  async startChatSession(options: { banner?: string } = {}): Promise<void> {
    const readline = await import("node:readline/promises");
    const { stdin: input, stdout: output } = await import("node:process");

    console.log("==========================================================");
    console.log(options.banner || `[NEXMON] Interactive Chat Session: ${this.config.name}`);
    console.log("==========================================================");
    console.log("Type your requests below. Type 'exit' or 'quit' to end session.\n");

    const rl = readline.createInterface({ input, output });

    while (true) {
      const userInput = await rl.question("\nUser > ");
      const trimmed = userInput.trim();
      if (!trimmed) continue;
      if (trimmed.toLowerCase() === "exit" || trimmed.toLowerCase() === "quit") {
        console.log("\nExiting chat session.");
        rl.close();
        break;
      }

      console.log("\n[NEXMON] Agent processing...\n");
      try {
        const result = await this.chat(trimmed);
        console.log("--------------------------------------------------");
        console.log(result.text);
        console.log("--------------------------------------------------");
      } catch (err) {
        console.error("\n[ERROR]", err instanceof Error ? err.message : String(err));
      }
    }
  }

  async resume(
    pausedResult: AgentRunResult,
    decision: ApprovalDecision,
    options: AgentRunOptions<TContext> = {},
  ): Promise<AgentRunResult> {
    if (pausedResult.status !== "paused" || !pausedResult.pendingApproval) {
      throw new Error(
        "Cannot resume an agent run that is not in 'paused' status with a pending approval.",
      );
    }

    const approval = pausedResult.pendingApproval;
    const messages = [...pausedResult.messages];

    const resolution = await this.resolveApprovalDecision(approval, decision, messages);
    messages.push(resolution.message);

    return runAgentExecutionLoop<TContext>(this.config, {
      ...options,
      runId: pausedResult.runId,
      messages,
    });
  }

  async resumeFromStore(options: ResumeFromStoreOptions): Promise<AgentRunResult> {
    const events =
      options.stepNumber !== undefined
        ? await options.eventStore.getEventsUpToStep(options.runId, options.stepNumber)
        : await options.eventStore.getEvents(options.runId);

    if (events.length === 0) {
      throw new Error(`No events found in EventStore for runId: ${options.runId}`);
    }

    const state = reconstructStateFromEvents(events, options.stepNumber);
    const messages = [...state.messages];

    if (options.decision && state.pendingApproval) {
      const approval = state.pendingApproval;

      await options.eventStore.append({
        id: `evt_${Date.now()}_res`,
        runId: options.runId,
        timestamp: Date.now(),
        sequence: events.length + 1,
        stepNumber: state.lastStepNumber,
        type: "approval_resolved",
        payload: {
          requestId: approval.id,
          toolName: approval.toolName,
          decision: options.decision,
        },
      });

      const resolution = await this.resolveApprovalDecision(approval, options.decision, messages);
      messages.push(resolution.message);

      await options.eventStore.append({
        id: `evt_${Date.now()}_exec`,
        runId: options.runId,
        timestamp: Date.now(),
        sequence: events.length + 2,
        stepNumber: state.lastStepNumber,
        type: "tool_call_executed",
        payload: {
          toolCallId: resolution.toolCallId,
          toolName: approval.toolName,
          args: approval.input,
          ...(resolution.result !== undefined ? { result: resolution.result } : {}),
          ...(resolution.error !== undefined ? { error: resolution.error } : {}),
        },
      });
    }

    if (options.extraPrompt) {
      messages.push({
        role: "user",
        content: options.extraPrompt,
      });
    }

    return runAgentExecutionLoop<TContext>(this.config, {
      runId: options.runId,
      eventStore: options.eventStore,
      messages,
      signal: options.signal,
    });
  }

  async remember(text: string, metadata?: Record<string, unknown>): Promise<string> {
    if (!this.config.vectorStore) {
      throw new Error("Cannot call remember(): No VectorStore configured on this Agent.");
    }
    const ids = await this.config.vectorStore.addDocuments([
      {
        id: crypto.randomUUID(),
        text,
        metadata,
      },
    ]);
    return ids[0];
  }

  async recall(query: string | number[], k = 4, filter?: Record<string, unknown>) {
    if (!this.config.vectorStore) {
      throw new Error("Cannot call recall(): No VectorStore configured on this Agent.");
    }
    return this.config.vectorStore.similaritySearch(query, k, filter);
  }

  async delegate(
    targetAgent: Agent<Record<string, unknown>>,
    input: string | AgentRunOptions<Record<string, unknown>>,
  ): Promise<DelegationResult> {
    return delegateToSubagent({
      agent: targetAgent,
      input,
    });
  }
}

export function createAgent<
  TContext extends Record<string, unknown> = Record<string, unknown>,
>(config: AgentConfig<TContext>): Agent<TContext> {
  return new Agent<TContext>(config);
}
