import type { AgentEvent } from "../events/types.js";
import type { LLMMessage, LLMToolDefinition } from "../providers/base.js";
import { calculateCost } from "../telemetry/cost.js";
import { noopTelemetry } from "../telemetry/noop.js";
import { evaluateToolGovernance } from "../tools/governance.js";
import type { ApprovalDecision, ApprovalRequest } from "../tools/interrupt.js";
import type { Tool } from "../tools/types.js";
import { toolToOpenAIFunction } from "../tools/types.js";
import { logTokenConsumption } from "../utils/logger.js";
import { Provider } from "../providers/openai-compat.js";
import { SecurityGuardrail } from "../security/guardrails.js";
import { withRetry } from "../utils/retry.js";
import type {
  AgentConfig,
  AgentRunOptions,
  AgentRunResult,
  ExecutedToolCall,
  StepResult,
} from "./types.js";

export async function runAgentExecutionLoop(
  config: AgentConfig,
  options: AgentRunOptions = {},
): Promise<AgentRunResult> {
  const provider =
    config.provider ||
    new Provider({
      ...config.providerOptions,
      model: config.model || config.providerOptions?.model || process.env.NEXMON_MODEL || "gpt-4o-mini",
    });
  const maxSteps = config.maxSteps ?? 10;
  const messages: LLMMessage[] = [];
  const eventStore = options.eventStore || config.eventStore;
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

  let sequence = 1;
  const emit = async (
    event: Omit<AgentEvent, "id" | "runId" | "sequence" | "timestamp">,
  ): Promise<void> => {
    if (!eventStore) return;
    const fullEvent = {
      ...event,
      id: `evt_${Date.now()}_${sequence}`,
      runId,
      sequence: sequence++,
      timestamp: Date.now(),
    } as AgentEvent;
    await eventStore.append(fullEvent);
  };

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

    const DEFAULT_SDK_SYSTEM_PROMPT = `You are an autonomous AI Agent operating inside the Nexmon Agent SDK runtime environment.

### Core Execution Pipeline Rules:
1. **Tool-Driven Action**:
   - If tools are registered (e.g., write_file, read_file, list_directory, code_interpreter, http_fetch), you MUST execute real actions by invoking the proper tool function calls.
   - NEVER output text descriptions claiming you created/modified files or ran code unless you actually invoked the corresponding tool during execution.

2. **Step-by-Step Execution & Self-Correction**:
   - Inspect workspace structure or existing context first when working on code or files.
   - If a tool call fails or returns an error, analyze the failure payload, self-correct your inputs, and retry tool execution.

3. **Output & Response Formatting**:
   - When completing your run loop, synthesize your final response in clear, structured Markdown:
     - **Summary**: Concise overview of what was accomplished.
     - **Artifacts & Files**: List of specific file paths created, modified, or tools executed.
     - **Verification & Next Steps**: Clear, actionable instructions for the user to run, test, or verify the outputs.`;

    const systemPromptContent = config.instructions
      ? `${DEFAULT_SDK_SYSTEM_PROMPT}\n\nAdditional Agent Instructions:\n${config.instructions}`
      : DEFAULT_SDK_SYSTEM_PROMPT;

    messages.push({
      role: "system",
      content: systemPromptContent,
    });

    if (options.messages && options.messages.length > 0) {
      messages.push(...options.messages);
    }

    const guardrailConfig = options.guardrails || config.guardrails;
    const securityGuardrail = new SecurityGuardrail(guardrailConfig);

    if (options.prompt) {
      let finalPrompt = options.prompt;
      if (guardrailConfig) {
        const inputEval = securityGuardrail.evaluateInput(options.prompt, guardrailConfig);
        if (!inputEval.allowed) {
          throw new Error(`Security Violation: Input prompt blocked by security guardrails. ${inputEval.violations?.join("; ")}`);
        }
        if (inputEval.sanitizedInput) {
          finalPrompt = inputEval.sanitizedInput;
        }
      }
      messages.push({
        role: "user",
        content: finalPrompt,
      });
    }

    // biome-ignore lint/suspicious/noExplicitAny: Map of registered tools
    const toolMap = new Map<string, Tool<any, any>>();
    const toolDefinitions: LLMToolDefinition[] = [];

    if (config.tools && config.tools.length > 0) {
      for (const tool of config.tools) {
        toolMap.set(tool.name, tool);
        toolDefinitions.push(toolToOpenAIFunction(tool));
      }
    }

    const steps: StepResult[] = [];
    let finalText = "";

    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let totalEstimatedCostUsd = 0;

    let executionStatus: "completed" | "paused" | "failed" = "completed";
    let pendingApproval: ApprovalRequest | undefined;

    const workingMemory = options.workingMemory || config.workingMemory;
    const isVerbose = options.verbose ?? config.verbose ?? false;

    for (let stepNumber = 1; stepNumber <= maxSteps; stepNumber++) {
      const stepStartTime = Date.now();
      const stepSpan = telemetry.startSpan("agent.step", {
        parentContext: rootSpan.context,
        attributes: {
          "agent.step_number": stepNumber,
          "agent.run_id": runId,
        },
      });

      await emit({
        type: "step_started",
        stepNumber,
        payload: {},
      });

      const outgoingMessages = workingMemory
        ? workingMemory.prepareMessages({ messages })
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

      try {
        const genOpts = {
          messages: outgoingMessages,
          tools: toolDefinitions.length > 0 ? toolDefinitions : undefined,
          temperature: config.temperature,
          signal: options.signal,
          ...(config.responseSchema ? { response_format: { type: "json_object" as const } } : {}),
        };

        if (options.stream) {
          response = await withRetry(async () => {
            const streamIterable = provider.stream(genOpts);
            let fullText = "";
            let finishReason = "stop";
            // biome-ignore lint/suspicious/noExplicitAny: accumulator
            const toolCallMap = new Map<number, any>();

            for await (const chunk of streamIterable) {
              if (chunk.delta.content) {
                fullText += chunk.delta.content;
                await emit({ type: "text_streamed", stepNumber, payload: { textDelta: chunk.delta.content } });
              }
              if (chunk.delta.tool_calls) {
                for (const tcDelta of chunk.delta.tool_calls) {
                  const idx = tcDelta.index ?? 0;
                  if (!toolCallMap.has(idx)) {
                    toolCallMap.set(idx, { id: tcDelta.id, type: "function", function: { name: tcDelta.function?.name || "", arguments: "" } });
                  }
                  const existing = toolCallMap.get(idx);
                  if (tcDelta.function?.arguments) {
                    existing.function.arguments += tcDelta.function.arguments;
                  }
                }
                await emit({ type: "tool_call_streamed", stepNumber, payload: { toolCallDelta: chunk.delta.tool_calls } });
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
          }, config.maxRetries ?? 0, config.timeoutMs);
        } else {
          response = await withRetry(
            () => provider.generate(genOpts),
            config.maxRetries ?? 0,
            config.timeoutMs
          );
        }

        const llmDuration = Date.now() - llmStartTime;
        llmSpan.setAttribute("llm.latency_ms", llmDuration);

        if (response.usage) {
          const pTokens = response.usage.prompt_tokens || 0;
          const cTokens = response.usage.completion_tokens || 0;
          promptTokens += pTokens;
          completionTokens += cTokens;
          totalTokens += response.usage.total_tokens || 0;

          const cost = calculateCost(provider.model, {
            prompt_tokens: pTokens,
            completion_tokens: cTokens,
          });
          totalEstimatedCostUsd += cost.totalCostUsd;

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

        rootSpan.setStatus("error", genErrMsg);
        executionStatus = "failed";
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
      messages.push(assistantMessage);

      if (assistantMessage.content) {
        finalText = assistantMessage.content;
      }

      const toolCalls = assistantMessage.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        if (config.responseSchema && finalText) {
          let parsedJson: unknown;
          try {
            parsedJson = JSON.parse(finalText);
          } catch (e) {
            const errorMsg = "Output Validation Error: Your response was not valid JSON. Please return valid JSON matching the required schema.";
            messages.push({ role: "user", content: errorMsg });
            continue; // Loop again to self-heal
          }
          const parseResult = config.responseSchema.safeParse(parsedJson);
          if (!parseResult.success) {
            // biome-ignore lint/suspicious/noExplicitAny: generic error formatting
            const validationErrorStr = parseResult.error.issues.map((i: any) => `${i.path.join(".") || "root"}: ${i.message}`).join("; ");
            messages.push({ role: "user", content: `Output Validation Error: Your JSON response failed schema validation: ${validationErrorStr}. Please correct it.` });
            continue; // Loop again to self-heal
          }
          finalText = JSON.stringify(parseResult.data, null, 2);
        }

        steps.push({
          stepNumber,
          response,
          toolCallsExecuted: [],
          durationMs: Date.now() - stepStartTime,
        });
        await emit({
          type: "step_completed",
          stepNumber,
          payload: {},
        });
        stepSpan.setStatus("ok");
        stepSpan.end();
        break;
      }

      const executedToolCalls: ExecutedToolCall[] = [];
      let pauseLoop = false;

      for (const toolCall of toolCalls) {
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

        if (!tool) {
          const errorMsg = `Tool Error: Tool '${toolName}' is not registered with this agent. Available tools: ${Array.from(toolMap.keys()).join(", ")}`;
          messages.push({
            role: "tool",
            name: toolName,
            tool_call_id: toolCall.id,
            content: errorMsg,
          });
          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: toolCall.function.arguments,
            error: errorMsg,
          });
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
          continue;
        }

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
          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: toolCall.function.arguments,
            error: parseError,
          });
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
          continue;
        }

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

          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: rawArgs,
            error: selfHealingErrorMsg,
          });
          toolSpan.setStatus("error", selfHealingErrorMsg);
          toolSpan.setAttribute("tool.is_error", true);
          toolSpan.end();

          await emit({
            type: "tool_call_executed",
            stepNumber,
            payload: {
              toolCallId: toolCall.id,
              toolName,
              args: rawArgs,
              error: selfHealingErrorMsg,
            },
          });
          continue;
        }

        const securityContext = options.securityContext || config.securityContext;
        const toolContext = {
          agentName: config.name,
          stepNumber,
          securityContext,
        };

        // --- Governance & HITL Evaluation ---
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
          payload: {
            toolName,
            args: parseResult.data,
            evaluation: governance,
          },
        });

        if (governance.isBlocked) {
          const blockErrorMsg = `Tool Security Policy Error: Execution of '${toolName}' was BLOCKED by governance policy. ${governance.reason || ""}`;
          messages.push({
            role: "tool",
            name: toolName,
            tool_call_id: toolCall.id,
            content: blockErrorMsg,
          });
          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: parseResult.data,
            error: blockErrorMsg,
            governanceEvaluation: governance,
          });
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
          continue;
        }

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

          await emit({
            type: "approval_requested",
            stepNumber,
            payload: { request: approvalReq },
          });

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
              payload: {
                requestId: approvalReq.id,
                toolName,
                decision,
              },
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

              executedToolCalls.push({
                toolCallId: toolCall.id,
                toolName,
                args: parseResult.data,
                error: rejectionFeedback,
                governanceEvaluation: governance,
                approvalDecision: decision,
              });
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
              continue;
            }
          } else {
            // Pause execution if no approval handler is provided
            executionStatus = "paused";
            pendingApproval = approvalReq;
            pauseLoop = true;
            toolSpan.setStatus("ok", "paused_for_approval");
            toolSpan.end();

            await emit({
              type: "run_paused",
              stepNumber,
              payload: { pendingApproval: approvalReq },
            });
            break;
          }
        }

        // Execute tool cleanly if allowed or approved
        try {
          if (isVerbose) {
            const argStr = JSON.stringify(parseResult.data || {});
            const argPreview = argStr.length > 90 ? `${argStr.slice(0, 90)}...` : argStr;
            console.log(`  [Step ${stepNumber}] Executing tool '${toolName}' (${argPreview})`);
          }

          const result = await tool.execute(parseResult.data, toolContext);
          const contentString = typeof result === "string" ? result : JSON.stringify(result);

          if (isVerbose) {
            console.log(`  [Step ${stepNumber}] Tool '${toolName}' completed (${Date.now() - toolStartTime}ms)`);
          }

          messages.push({
            role: "tool",
            name: toolName,
            tool_call_id: toolCall.id,
            content: contentString,
          });

          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: parseResult.data,
            result,
            governanceEvaluation: governance,
            approvalDecision: decision,
          });

          toolSpan.setAttribute("tool.duration_ms", Date.now() - toolStartTime);
          toolSpan.setStatus("ok");
          toolSpan.end();

          await emit({
            type: "tool_call_executed",
            stepNumber,
            payload: {
              toolCallId: toolCall.id,
              toolName,
              args: parseResult.data,
              result,
            },
          });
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

          executedToolCalls.push({
            toolCallId: toolCall.id,
            toolName,
            args: parseResult.data,
            error: execErrorMsg,
            governanceEvaluation: governance,
            approvalDecision: decision,
          });

          toolSpan.recordException(execError instanceof Error ? execError : execErrorMsg);
          toolSpan.setStatus("error", execErrorMsg);
          toolSpan.setAttribute("tool.is_error", true);
          toolSpan.end();

          await emit({
            type: "tool_call_executed",
            stepNumber,
            payload: {
              toolCallId: toolCall.id,
              toolName,
              args: parseResult.data,
              error: execErrorMsg,
            },
          });
        }
      }

      const stepResult: StepResult = {
        stepNumber,
        response,
        toolCallsExecuted: executedToolCalls,
        durationMs: Date.now() - stepStartTime,
      };

      steps.push(stepResult);

      const onStepHandler = options.onStep || config.onStep;
      if (onStepHandler) {
        await onStepHandler(stepResult);
      }

      stepSpan.setStatus("ok");
      stepSpan.end();

      if (pauseLoop) {
        break;
      }

      await emit({
        type: "step_completed",
        stepNumber,
        payload: {},
      });
    }

    const totalDurationMs = Date.now() - runStartTime;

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
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
        estimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(6)),
        totalDurationMs,
      },
      ...(pendingApproval ? { pendingApproval } : {}),
    };

    if (executionStatus === "completed") {
      rootSpan.setStatus("ok");
      await emit({
        type: "run_completed",
        payload: { finalText, status: executionStatus },
      });
    }

    logTokenConsumption(result, {
      agentName: config.name,
      model: provider.model,
      providerName: provider.name,
    });

    return result;
  } catch (err) {
    rootSpan.recordException(err instanceof Error ? err : String(err));
    rootSpan.setStatus("error");
    throw err;
  } finally {
    rootSpan.end();
  }
}
