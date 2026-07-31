import type { AgentEvent } from "../events/types.js";
import type { EventStore } from "../events/types.js";
import type { WorkingMemory } from "../memory/index.js";
import type { LLMMessage, LLMProvider, LLMToolDefinition } from "../providers/base.js";
import { Provider } from "../providers/openai-compat.js";
import { SecurityGuardrail } from "../security/guardrails.js";
import type { SecurityContext, SecurityGuardrailConfig } from "../security/types.js";
import { calculateCost } from "../telemetry/cost.js";
import { noopTelemetry } from "../telemetry/noop.js";
import type { Span, TelemetryProvider } from "../telemetry/types.js";
import { evaluateToolGovernance } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";
import { toolToOpenAIFunction, zodToJsonSchema } from "../tools/types.js";
import { logTokenConsumption } from "../utils/logger.js";
import { withRetry } from "../utils/retry.js";
import type {
  AgentConfig,
  AgentRunOptions,
  AgentRunResult,
  ExecutedToolCall,
  StepResult,
  TokenBudget,
} from "./types.js";

/**
 * Shared mutable context for the agent execution loop.
 * Passed by reference to helper functions to avoid returning large state objects.
 */
interface RunContext<TContext extends Record<string, unknown> = Record<string, unknown>> {
  config: AgentConfig<TContext>;
  options: AgentRunOptions<TContext>;
  provider: LLMProvider;
  maxSteps: number;
  messages: LLMMessage[];
  eventStore: EventStore | undefined;
  onEvent?: (event: AgentEvent) => void | Promise<void>;
  runId: string;
  telemetry: TelemetryProvider;
  rootSpan: Span;
  sequence: number;
  // biome-ignore lint/suspicious/noExplicitAny: Map of registered tools
  toolMap: Map<string, Tool<any, any, any>>;
  toolDefinitions: LLMToolDefinition[];
  steps: StepResult[];
  finalText: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  executionStatus: "completed" | "paused" | "failed" | "budget_exceeded";
  pendingApproval: ApprovalRequest | undefined;
  workingMemory: WorkingMemory | undefined;
  isVerbose: boolean;
  guardrailConfig: SecurityGuardrailConfig | undefined;
  securityGuardrail: SecurityGuardrail;
  runStartTime: number;
  userContext: TContext | undefined;
  parallelToolExecution: boolean;
  tokenBudget: TokenBudget | undefined;
  promptCaching: boolean;
}

/**
 * Creates the emit function for appending events to the event store and invoking onEvent.
 */
function createEmitFn(
  eventStore: EventStore | undefined,
  onEvent: ((event: AgentEvent) => void | Promise<void>) | undefined,
  runId: string,
  context: { sequence: number },
) {
  return async (
    event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">,
  ): Promise<void> => {
    const fullEvent = {
      ...event,
      id: `evt_${Date.now()}_${context.sequence}`,
      runId,
      sequence: context.sequence++,
      timestamp: Date.now(),
    } as AgentEvent;

    if (eventStore) {
      await eventStore.append(fullEvent);
    }
    if (onEvent) {
      await onEvent(fullEvent);
    }
  };
}

/**
 * Initializes the run context with provider, telemetry, and shared state.
 */
function createRunContext<
  TContext extends Record<string, unknown> = Record<string, unknown>,
>(
  config: AgentConfig<TContext>,
  options: AgentRunOptions<TContext>,
): RunContext<TContext> {
  const provider =
    config.provider ||
    new Provider({
      ...config.providerOptions,
      model:
        config.model || config.providerOptions?.model || process.env.NEXMON_MODEL || "gpt-4o-mini",
    });

  const maxSteps = config.maxSteps ?? 10;
  const messages: LLMMessage[] = [];
  const eventStore = options.eventStore || config.eventStore;
  const onEvent = options.onEvent || config.onEvent;
  const runId =
    options.runId ||
    config.runId ||
    `run_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const telemetry = options.telemetry || config.telemetry || noopTelemetry;
  const runStartTime = Date.now();

  const rootSpan = telemetry.startSpan("agent.run", {
    attributes: {
      "agent.name": config.name || "Agent",
      "agent.run_id": runId,
      "agent.max_steps": maxSteps,
    },
  });

  const guardrailConfig = options.guardrails || config.guardrails;
  const securityGuardrail = new SecurityGuardrail(guardrailConfig);
  const workingMemory = options.workingMemory || config.workingMemory;
  const isVerbose = options.verbose ?? config.verbose ?? false;
  const userContext = (options.context ?? config.context) as TContext | undefined;
  const parallelToolExecution = config.parallelToolExecution ?? true;
  const tokenBudget = config.tokenBudget;
  const promptCaching = config.promptCaching ?? true;

  // biome-ignore lint/suspicious/noExplicitAny: Map of registered tools
  const toolMap = new Map<string, Tool<any, any, any>>();
  const toolDefinitions: LLMToolDefinition[] = [];

  if (config.tools && config.tools.length > 0) {
    for (const tool of config.tools) {
      toolMap.set(tool.name, tool);
      toolDefinitions.push(toolToOpenAIFunction(tool));
    }
  }

  return {
    config,
    options,
    provider,
    maxSteps,
    messages,
    eventStore,
    onEvent,
    runId,
    telemetry,
    rootSpan,
    sequence: 1,
    toolMap,
    toolDefinitions,
    steps: [],
    finalText: "",
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    totalEstimatedCostUsd: 0,
    executionStatus: "completed",
    pendingApproval: undefined,
    workingMemory,
    isVerbose,
    guardrailConfig,
    securityGuardrail,
    runStartTime,
    userContext,
    parallelToolExecution,
    tokenBudget,
    promptCaching,
  };
}

/**
 * Builds the system prompt from the default SDK prompt and agent instructions.
 */
function buildSystemPrompt(config: AgentConfig): string {
  const DEFAULT_SDK_SYSTEM_PROMPT = `You are an autonomous AI Agent operating inside the Nexmon Agent SDK runtime environment.

### Core Execution Pipeline Rules:
1. **Think Before You Act (Cognitive Pipeline)**:
   - Always analyze the user's request and break down the problem before taking action.
   - You may write out your reasoning in Markdown using bold headers like **Initial Analysis:**, **Plan:**, or **Verification:** before invoking tools or delivering your final output.

2. **Tool-Driven Action**:
   - If tools are registered (e.g., write_file, read_file, list_directory, code_interpreter, http_fetch), you MUST execute real actions by invoking the proper tool function calls based on your Plan.
   - NEVER output text descriptions claiming you created/modified files or ran code unless you actually invoked the corresponding tool during execution.

3. **Step-by-Step Execution & Self-Correction**:
   - Inspect workspace structure or existing context first when working on code or files.
   - If a tool call fails or returns an error, analyze the failure payload, self-correct your inputs, and retry tool execution.

4. **Output & Response Formatting**:
   - When completing your run loop, synthesize your final response in clear, structured Markdown:
     - **Summary**: Concise overview of what was accomplished.
     - **Artifacts & Files**: List of specific file paths created, modified, or tools executed.
     - **Verification & Next Steps**: Clear, actionable instructions for the user to run, test, or verify the outputs.`;

  return config.instructions
    ? `${DEFAULT_SDK_SYSTEM_PROMPT}\n\nAdditional Agent Instructions:\n${config.instructions}`
    : DEFAULT_SDK_SYSTEM_PROMPT;
}

/**
 * Prepares the initial messages (system prompt, initial messages, and user prompt with guardrails).
 */
function prepareInitialMessages(ctx: RunContext<Record<string, unknown>>): void {
  const { config, options, messages, guardrailConfig, securityGuardrail } = ctx;

  const systemPromptContent = buildSystemPrompt(config);
  const systemMsg: LLMMessage = { role: "system", content: systemPromptContent };
  if (ctx.promptCaching) {
    systemMsg.cache_control = { type: "ephemeral" };
  }
  messages.push(systemMsg);

  if (options.messages && options.messages.length > 0) {
    messages.push(...options.messages);
  }

  if (options.prompt) {
    let finalPrompt = options.prompt;
    if (guardrailConfig) {
      const inputEval = securityGuardrail.evaluateInput(options.prompt, guardrailConfig);
      if (!inputEval.allowed) {
        throw new Error(
          `Security Violation: Input prompt blocked by security guardrails. ${inputEval.violations?.join("; ")}`,
        );
      }
      if (inputEval.sanitizedInput) {
        finalPrompt = inputEval.sanitizedInput;
      }
    }
    messages.push({ role: "user", content: finalPrompt });
  }
}

/**
 * Generates the LLM response for a single step, handling both streaming and non-streaming modes.
 * Returns the response and updates token/cost tracking in the context.
 */
async function generateLLMResponse(
  ctx: RunContext<Record<string, unknown>>,
  stepNumber: number,
  stepSpan: Span,
  emit: (event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">) => Promise<void>,
): Promise<{ response: Awaited<ReturnType<typeof ctx.provider.generate>>; shouldBreak: boolean }> {
  const { config, options, provider, messages, toolDefinitions, telemetry } = ctx;

  const outgoingMessages = ctx.workingMemory
    ? ctx.workingMemory.prepareMessages({ messages })
    : messages;

  await emit({
    type: "llm_call_started",
    stepNumber,
    payload: {
      messages: [...outgoingMessages],
      temperature: config.temperature,
    },
  });

  const llmSpan = telemetry.startSpan("llm.generate", {
    parentContext: stepSpan.context,
    attributes: {
      "llm.model": provider.model,
      "llm.provider": provider.name,
    },
  });

  let response: Awaited<ReturnType<typeof provider.generate>>;
  const llmStartTime = Date.now();

  const retryOnRetry = (attempt: number, delayMs: number, error: unknown) => {
    llmSpan.setAttribute(`llm.retry.${attempt}.delay_ms`, delayMs);
    if (ctx.isVerbose) {
      console.log(
        `  [LLM Retry ${attempt}] Backing off for ${delayMs}ms due to: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  try {
    const genOpts = {
      messages: outgoingMessages,
      tools: toolDefinitions.length > 0 ? toolDefinitions : undefined,
      temperature: config.temperature,
      signal: options.signal,
      ...(config.responseSchema
        ? {
            response_format: {
              type: "json_schema" as const,
              json_schema: {
                name: "structured_response",
                schema: zodToJsonSchema(config.responseSchema),
                strict: true,
              },
            } as const,
          }
        : {}),
    };

    if (options.stream) {
      response = await withRetry(
        async () => {
          const streamIterable = provider.stream(genOpts);
          let fullText = "";
          let finishReason = "stop";
          // biome-ignore lint/suspicious/noExplicitAny: accumulator
          const toolCallMap = new Map<number, any>();

          for await (const chunk of streamIterable) {
            if (chunk.delta.content) {
              fullText += chunk.delta.content;
              await emit({
                type: "text_streamed",
                stepNumber,
                payload: { textDelta: chunk.delta.content },
              });
            }
            if (chunk.delta.tool_calls) {
              for (const tcDelta of chunk.delta.tool_calls) {
                const idx = tcDelta.index ?? 0;
                if (!toolCallMap.has(idx)) {
                  toolCallMap.set(idx, {
                    id: tcDelta.id,
                    type: "function",
                    function: { name: tcDelta.function?.name || "", arguments: "" },
                  });
                }
                const existing = toolCallMap.get(idx);
                if (tcDelta.function?.arguments) {
                  existing.function.arguments += tcDelta.function.arguments;
                }
              }
              await emit({
                type: "tool_call_streamed",
                stepNumber,
                payload: { toolCallDelta: chunk.delta.tool_calls },
              });
            }
            if (chunk.finish_reason) {
              finishReason = chunk.finish_reason;
            }
          }

          const toolCallsArray = Array.from(toolCallMap.values());
          return {
            message: {
              role: "assistant",
              content: fullText || null,
              ...(toolCallsArray.length > 0 ? { tool_calls: toolCallsArray } : {}),
            },
            finish_reason: finishReason,
          };
        },
        config.maxRetries ?? 0,
        config.timeoutMs,
        retryOnRetry,
      );
    } else {
      response = await withRetry(
        () => provider.generate(genOpts),
        config.maxRetries ?? 0,
        config.timeoutMs,
        retryOnRetry,
      );
    }

    const llmDuration = Date.now() - llmStartTime;
    llmSpan.setAttribute("llm.latency_ms", llmDuration);

    if (response.usage) {
      const pTokens = response.usage.prompt_tokens || 0;
      const cTokens = response.usage.completion_tokens || 0;
      ctx.promptTokens += pTokens;
      ctx.completionTokens += cTokens;
      ctx.totalTokens += pTokens + cTokens;

      const cost = calculateCost(provider.model, {
        prompt_tokens: pTokens,
        completion_tokens: cTokens,
      });
      ctx.totalEstimatedCostUsd += cost.totalCostUsd;

      llmSpan.setAttributes({
        "llm.prompt_tokens": pTokens,
        "llm.completion_tokens": cTokens,
        "llm.total_tokens": pTokens + cTokens,
        "llm.estimated_cost_usd": cost.totalCostUsd,
      });
    }
    llmSpan.setStatus("ok");
  } catch (genErr) {
    const genErrMsg = genErr instanceof Error ? genErr.message : String(genErr);
    llmSpan.recordException(genErr instanceof Error ? genErr : genErrMsg);
    llmSpan.setStatus("error", genErrMsg);

    await emit({
      type: "run_failed",
      stepNumber,
      payload: { error: genErrMsg },
    });

    ctx.rootSpan.setStatus("error", genErrMsg);
    ctx.executionStatus = "failed";
    throw genErr;
  } finally {
    llmSpan.end();
  }

  await emit({
    type: "llm_call_completed",
    stepNumber,
    payload: { response },
  });

  const assistantMessage = response.message;
  ctx.messages.push(assistantMessage);

  if (assistantMessage.content) {
    if (ctx.isVerbose) {
      console.log(`\n  [Step ${stepNumber}] Agent Thought:\n${assistantMessage.content}\n`);
    }
    ctx.finalText = assistantMessage.content;
  }

  return { response, shouldBreak: false };
}

/**
 * Checks token consumption against configured token budget limits.
 */
async function checkTokenBudget(
  ctx: RunContext<Record<string, unknown>>,
  stepNumber: number,
  emit: (event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">) => Promise<void>,
): Promise<boolean> {
  if (!ctx.tokenBudget) return false;

  const { maxPromptTokens, maxCompletionTokens, maxTotalTokens } = ctx.tokenBudget;

  let exceededType: "prompt_tokens" | "completion_tokens" | "total_tokens" | undefined;
  let limit = 0;
  let actual = 0;

  if (maxPromptTokens && ctx.promptTokens > maxPromptTokens) {
    exceededType = "prompt_tokens";
    limit = maxPromptTokens;
    actual = ctx.promptTokens;
  } else if (maxCompletionTokens && ctx.completionTokens > maxCompletionTokens) {
    exceededType = "completion_tokens";
    limit = maxCompletionTokens;
    actual = ctx.completionTokens;
  } else if (maxTotalTokens && ctx.totalTokens > maxTotalTokens) {
    exceededType = "total_tokens";
    limit = maxTotalTokens;
    actual = ctx.totalTokens;
  }

  if (exceededType) {
    ctx.executionStatus = "budget_exceeded";
    await emit({
      type: "token_budget_exceeded",
      stepNumber,
      payload: {
        budgetType: exceededType,
        limit,
        actual,
      },
    });
    return true;
  }
  return false;
}

/**
 * Validates structured output against the response schema.
 * Returns true if the loop should continue (self-heal), false if output is valid.
 */
function validateStructuredOutput(ctx: RunContext<Record<string, unknown>>): boolean {
  const { config, finalText, messages } = ctx;
  if (!config.responseSchema || !finalText) return false;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(finalText);
  } catch {
    const errorMsg =
      "Output Validation Error: Your response was not valid JSON. Please return valid JSON matching the required schema.";
    messages.push({ role: "user", content: errorMsg });
    return true; // Loop again to self-heal
  }

  const parseResult = config.responseSchema.safeParse(parsedJson);
  if (!parseResult.success) {
    const validationErrorStr = parseResult.error.issues
      // biome-ignore lint/suspicious/noExplicitAny: generic error formatting
      .map((i: any) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    messages.push({
      role: "user",
      content: `Output Validation Error: Your JSON response failed schema validation: ${validationErrorStr}. Please correct it.`,
    });
    return true; // Loop again to self-heal
  }

  ctx.finalText = JSON.stringify(parseResult.data, null, 2);
  return false;
}

/**
 * Executes a single tool call, handling parameter validation, governance, dry run, and error trapping.
 */
async function executeSingleToolCall(
  ctx: RunContext<Record<string, unknown>>,
  // biome-ignore lint/suspicious/noExplicitAny: generic tool call structure
  toolCall: any,
  stepNumber: number,
  stepSpan: Span,
  emit: (event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">) => Promise<void>,
): Promise<{ executedToolCall: ExecutedToolCall; pauseLoop: boolean }> {
  const { config, options, messages, toolMap, telemetry, isVerbose, userContext } = ctx;
  const toolName = toolCall.function.name;
  const tool = toolMap.get(toolName);

  const toolSpan = telemetry.startSpan("tool.execute", {
    parentContext: stepSpan.context,
    attributes: {
      "tool.name": toolName,
      "tool.call_id": toolCall.id,
      "tool.risk_level": tool?.riskLevel || "LOW",
    },
  });

  const toolStartTime = Date.now();

  await emit({
    type: "tool_call_requested",
    stepNumber,
    payload: {
      toolCallId: toolCall.id,
      toolName,
      args: toolCall.function.arguments,
    },
  });

  // Handle missing tool
  if (!tool) {
    const errorMsg = `Tool Error: Tool '${toolName}' is not registered with this agent. Available tools: ${Array.from(toolMap.keys()).join(", ")}`;
    messages.push({ role: "tool", name: toolName, tool_call_id: toolCall.id, content: errorMsg });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: toolCall.function.arguments,
      error: errorMsg,
    };
    toolSpan.setStatus("error", errorMsg);
    toolSpan.setAttribute("tool.is_error", true);
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: {
        toolCallId: toolCall.id,
        toolName,
        args: toolCall.function.arguments,
        error: errorMsg,
      },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  }

  // Parse tool arguments
  let rawArgs: unknown;
  try {
    rawArgs = JSON.parse(toolCall.function.arguments || "{}");
  } catch (err) {
    const parseError = `Tool Input Error: Failed to parse tool call arguments as JSON: ${err instanceof Error ? err.message : String(err)}`;
    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: parseError,
    });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: toolCall.function.arguments,
      error: parseError,
    };
    toolSpan.setStatus("error", parseError);
    toolSpan.setAttribute("tool.is_error", true);
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: {
        toolCallId: toolCall.id,
        toolName,
        args: toolCall.function.arguments,
        error: parseError,
      },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  }

  // Validate tool arguments
  const parseResult = tool.parameters.safeParse(rawArgs);
  if (!parseResult.success) {
    const validationErrorStr = parseResult.error.issues
      .map(
        (issue: { path: (string | number)[]; message: string }) =>
          `${issue.path.join(".") || "root"}: ${issue.message}`,
      )
      .join("; ");
    const selfHealingErrorMsg = `Tool Validation Error for '${toolName}': ${validationErrorStr}. Please fix the arguments according to the tool parameter schema and try again.`;
    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: selfHealingErrorMsg,
    });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: rawArgs,
      error: selfHealingErrorMsg,
    };
    toolSpan.setStatus("error", selfHealingErrorMsg);
    toolSpan.setAttribute("tool.is_error", true);
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: { toolCallId: toolCall.id, toolName, args: rawArgs, error: selfHealingErrorMsg },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  }

  const securityContext: SecurityContext | undefined =
    options.securityContext || config.securityContext;
  const toolContext = {
    agentName: config.name,
    stepNumber,
    securityContext,
    context: userContext,
  };

  // Governance & HITL Evaluation
  const governance = await evaluateToolGovernance(
    tool,
    parseResult.data,
    toolContext,
    config.governancePolicy,
  );

  toolSpan.setAttribute(
    "tool.governance_status",
    governance.isBlocked
      ? "blocked"
      : governance.requiresApproval
        ? "requires_approval"
        : "allowed",
  );

  await emit({
    type: "governance_evaluated",
    stepNumber,
    payload: { toolName, args: parseResult.data, evaluation: governance },
  });

  // Handle blocked tools
  if (governance.isBlocked) {
    const blockErrorMsg = `Tool Security Policy Error: Execution of '${toolName}' was BLOCKED by governance policy. ${governance.reason || ""}`;
    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: blockErrorMsg,
    });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: parseResult.data,
      error: blockErrorMsg,
      governanceEvaluation: governance,
    };
    toolSpan.setStatus("error", blockErrorMsg);
    toolSpan.setAttribute("tool.is_error", true);
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: {
        toolCallId: toolCall.id,
        toolName,
        args: parseResult.data,
        error: blockErrorMsg,
      },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  }

  // Handle approval requirement
  let decision: ApprovalDecision | undefined;

  if (governance.requiresApproval) {
    const approvalReq: ApprovalRequest = {
      id: `appr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      toolName,
      riskLevel: governance.riskLevel,
      input: parseResult.data,
      context: toolContext,
      reason: governance.reason,
      timestamp: Date.now(),
    };

    await emit({ type: "approval_requested", stepNumber, payload: { request: approvalReq } });

    const handler = options.onApprovalRequest || config.onApprovalRequest;

    if (handler) {
      try {
        decision = await handler(approvalReq);
      } catch (handlerErr) {
        decision = {
          approved: false,
          reason: `Approval handler threw an error: ${handlerErr instanceof Error ? handlerErr.message : String(handlerErr)}`,
        };
      }

      await emit({
        type: "approval_resolved",
        stepNumber,
        payload: { requestId: approvalReq.id, toolName, decision },
      });

      if (!decision.approved) {
        const rejectionFeedback = decision.humanFeedback
          ? `Tool call '${toolName}' was REJECTED by human approval policy. Human feedback: ${decision.humanFeedback}`
          : `Tool call '${toolName}' was REJECTED by human approval policy. Reason: ${decision.reason || "Approval denied by user."}`;
        messages.push({
          role: "tool",
          name: toolName,
          tool_call_id: toolCall.id,
          content: rejectionFeedback,
        });
        const executedTc: ExecutedToolCall = {
          toolCallId: toolCall.id,
          toolName,
          args: parseResult.data,
          error: rejectionFeedback,
          governanceEvaluation: governance,
          approvalDecision: decision,
        };
        toolSpan.setStatus("error", rejectionFeedback);
        toolSpan.setAttribute("tool.is_error", true);
        toolSpan.end();
        await emit({
          type: "tool_call_executed",
          stepNumber,
          payload: {
            toolCallId: toolCall.id,
            toolName,
            args: parseResult.data,
            error: rejectionFeedback,
          },
        });
        return { executedToolCall: executedTc, pauseLoop: false };
      }
    } else {
      // Pause execution if no approval handler is provided
      ctx.executionStatus = "paused";
      ctx.pendingApproval = approvalReq;
      toolSpan.setStatus("ok", "paused_for_approval");
      toolSpan.end();
      await emit({ type: "run_paused", stepNumber, payload: { pendingApproval: approvalReq } });
      const executedTc: ExecutedToolCall = {
        toolCallId: toolCall.id,
        toolName,
        args: parseResult.data,
        governanceEvaluation: governance,
      };
      return { executedToolCall: executedTc, pauseLoop: true };
    }
  }

  // Handle Dry Run Simulation Mode
  if (options.dryRun) {
    const mockResult =
      options.dryRunMocks?.[toolName] ??
      `[DRY RUN SIMULATION] Tool '${toolName}' call intercepted and mocked.`;
    const contentString = typeof mockResult === "string" ? mockResult : JSON.stringify(mockResult);

    if (isVerbose) {
      console.log(
        `  [Step ${stepNumber}] [DRY RUN] Tool '${toolName}' intercepted — not executed.`,
      );
    }

    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: contentString,
    });

    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: parseResult.data,
      result: mockResult,
      governanceEvaluation: governance,
      approvalDecision: decision,
      isDryRun: true,
    };

    toolSpan.setStatus("ok", "dry_run");
    toolSpan.end();

    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: {
        toolCallId: toolCall.id,
        toolName,
        args: parseResult.data,
        result: mockResult,
        isDryRun: true,
      },
    });

    return { executedToolCall: executedTc, pauseLoop: false };
  }

  // Execute tool
  try {
    if (isVerbose) {
      const argStr = JSON.stringify(parseResult.data || {});
      const argPreview = argStr.length > 90 ? `${argStr.slice(0, 90)}...` : argStr;
      console.log(`  [Step ${stepNumber}] Executing tool '${toolName}' (${argPreview})`);
    }

    const result = await tool.execute(parseResult.data, toolContext);
    const contentString = typeof result === "string" ? result : JSON.stringify(result);

    if (isVerbose) {
      console.log(
        `  [Step ${stepNumber}] Tool '${toolName}' completed (${Date.now() - toolStartTime}ms)`,
      );
    }

    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: contentString,
    });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: parseResult.data,
      result,
      governanceEvaluation: governance,
      approvalDecision: decision,
    };
    toolSpan.setAttribute("tool.duration_ms", Date.now() - toolStartTime);
    toolSpan.setStatus("ok");
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: { toolCallId: toolCall.id, toolName, args: parseResult.data, result },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  } catch (execError) {
    const execErrorMsg = `Tool Runtime Execution Failure in '${toolName}': ${execError instanceof Error ? execError.message : String(execError)}`;
    if (isVerbose) {
      console.log(`  [Step ${stepNumber}] Tool '${toolName}' failed: ${execErrorMsg}`);
    }
    messages.push({
      role: "tool",
      name: toolName,
      tool_call_id: toolCall.id,
      content: execErrorMsg,
    });
    const executedTc: ExecutedToolCall = {
      toolCallId: toolCall.id,
      toolName,
      args: parseResult.data,
      error: execErrorMsg,
      governanceEvaluation: governance,
      approvalDecision: decision,
    };
    toolSpan.recordException(execError instanceof Error ? execError : execErrorMsg);
    toolSpan.setStatus("error", execErrorMsg);
    toolSpan.setAttribute("tool.is_error", true);
    toolSpan.end();
    await emit({
      type: "tool_call_executed",
      stepNumber,
      payload: { toolCallId: toolCall.id, toolName, args: parseResult.data, error: execErrorMsg },
    });
    return { executedToolCall: executedTc, pauseLoop: false };
  }
}

/**
 * Executes all tool calls for a step, handling parallel execution or sequential fallback.
 * Returns whether the loop should pause.
 */
async function executeToolCalls(
  ctx: RunContext<Record<string, unknown>>,
  stepNumber: number,
  stepSpan: Span,
  response: Awaited<ReturnType<typeof ctx.provider.generate>>,
  emit: (event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">) => Promise<void>,
): Promise<{ executedToolCalls: ExecutedToolCall[]; pauseLoop: boolean }> {
  const toolCalls = response.message.tool_calls;
  const executedToolCalls: ExecutedToolCall[] = [];
  let pauseLoop = false;

  if (!toolCalls || toolCalls.length === 0) {
    return { executedToolCalls, pauseLoop };
  }

  if (ctx.parallelToolExecution) {
    const results = await Promise.allSettled(
      toolCalls.map((tc) => executeSingleToolCall(ctx, tc, stepNumber, stepSpan, emit)),
    );

    for (const res of results) {
      if (res.status === "fulfilled") {
        executedToolCalls.push(res.value.executedToolCall);
        if (res.value.pauseLoop) {
          pauseLoop = true;
        }
      }
    }
  } else {
    for (const toolCall of toolCalls) {
      const res = await executeSingleToolCall(ctx, toolCall, stepNumber, stepSpan, emit);
      executedToolCalls.push(res.executedToolCall);
      if (res.pauseLoop) {
        pauseLoop = true;
        break;
      }
    }
  }

  return { executedToolCalls, pauseLoop };
}

/**
 * Finalizes the run: applies output guardrails, constructs the result, and logs token consumption.
 */
function finalizeRun(ctx: RunContext<Record<string, unknown>>): AgentRunResult {
  const {
    config,
    options,
    provider,
    runId,
    messages,
    steps,
    executionStatus,
    pendingApproval,
    guardrailConfig,
    securityGuardrail,
    runStartTime,
  } = ctx;

  const totalDurationMs = Date.now() - runStartTime;

  let finalText = ctx.finalText;
  if (guardrailConfig) {
    const outputEval = securityGuardrail.evaluateOutput(finalText, guardrailConfig);
    if (outputEval.redactedOutput) {
      finalText = outputEval.redactedOutput;
    }
  }

  const result: AgentRunResult = {
    runId,
    status: executionStatus,
    text: finalText,
    messages,
    steps,
    usage: {
      prompt_tokens: ctx.promptTokens,
      completion_tokens: ctx.completionTokens,
      total_tokens: ctx.totalTokens,
      estimatedCostUsd: Number(ctx.totalEstimatedCostUsd.toFixed(6)),
      totalDurationMs,
    },
    ...(pendingApproval ? { pendingApproval } : {}),
  };

  if (executionStatus === "completed") {
    ctx.rootSpan.setStatus("ok");
  }

  logTokenConsumption(result, {
    agentName: config.name,
    model: provider.model,
    providerName: provider.name,
  });

  return result;
}

/**
 * Main orchestrator for the agent execution loop.
 * Thin function that delegates to focused helper functions.
 */
export async function runAgentExecutionLoop<
  TContext extends Record<string, unknown> = Record<string, unknown>,
>(
  config: AgentConfig<TContext>,
  options: AgentRunOptions<TContext> = {},
): Promise<AgentRunResult> {
  const ctx = createRunContext(config, options);
  const emit = createEmitFn(ctx.eventStore, ctx.onEvent, ctx.runId, ctx);

  try {
    await emit({
      type: "run_started",
      payload: {
        agentName: config.name,
        instructions: config.instructions,
        prompt: options.prompt,
        initialMessages: options.messages,
      },
    });

    prepareInitialMessages(ctx);

    for (let stepNumber = 1; stepNumber <= ctx.maxSteps; stepNumber++) {
      const stepStartTime = Date.now();
      const stepSpan = ctx.telemetry.startSpan("agent.step", {
        parentContext: ctx.rootSpan.context,
        attributes: {
          "agent.step_number": stepNumber,
          "agent.run_id": ctx.runId,
        },
      });

      await emit({ type: "step_started", stepNumber, payload: {} });

      const { response } = await generateLLMResponse(ctx, stepNumber, stepSpan, emit);

      // Check token budget after LLM call
      if (await checkTokenBudget(ctx, stepNumber, emit)) {
        const stepResult: StepResult = {
          stepNumber,
          response,
          toolCallsExecuted: [],
          durationMs: Date.now() - stepStartTime,
        };
        ctx.steps.push(stepResult);
        stepSpan.setStatus("error", "token_budget_exceeded");
        stepSpan.end();
        break;
      }

      const toolCalls = response.message.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        // No tool calls - check structured output validation
        if (validateStructuredOutput(ctx)) {
          // Self-heal: continue the loop
          ctx.steps.push({
            stepNumber,
            response,
            toolCallsExecuted: [],
            durationMs: Date.now() - stepStartTime,
          });
          await emit({ type: "step_completed", stepNumber, payload: {} });
          stepSpan.setStatus("ok");
          stepSpan.end();
          continue;
        }

        // Output is valid or no schema - we're done with this step
        ctx.steps.push({
          stepNumber,
          response,
          toolCallsExecuted: [],
          durationMs: Date.now() - stepStartTime,
        });
        await emit({ type: "step_completed", stepNumber, payload: {} });
        stepSpan.setStatus("ok");
        stepSpan.end();
        break;
      }

      // Execute tool calls
      const { executedToolCalls, pauseLoop } = await executeToolCalls(
        ctx,
        stepNumber,
        stepSpan,
        response,
        emit,
      );

      const stepResult: StepResult = {
        stepNumber,
        response,
        toolCallsExecuted: executedToolCalls,
        durationMs: Date.now() - stepStartTime,
      };
      ctx.steps.push(stepResult);

      const onStepHandler = options.onStep || config.onStep;
      if (onStepHandler) {
        await onStepHandler(stepResult);
      }

      stepSpan.setStatus("ok");
      stepSpan.end();

      if (pauseLoop) {
        break;
      }

      await emit({ type: "step_completed", stepNumber, payload: {} });
    }

    // Finalize and return result
    const result = finalizeRun(ctx);

    if (ctx.executionStatus === "completed") {
      await emit({
        type: "run_completed",
        payload: { finalText: result.text, status: ctx.executionStatus },
      });
    }

    return result;
  } catch (err) {
    ctx.rootSpan.recordException(err instanceof Error ? err : String(err));
    ctx.rootSpan.setStatus("error");
    throw err;
  } finally {
    ctx.rootSpan.end();
  }
}
