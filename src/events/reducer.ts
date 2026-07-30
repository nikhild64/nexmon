import type { LLMMessage } from "../providers/base.js";
import type { AgentEvent, ReconstructedState } from "./types.js";

export function reconstructStateFromEvents(
  events: AgentEvent[],
  upToStep?: number,
): ReconstructedState {
  if (!events || events.length === 0) {
    return {
      runId: "",
      messages: [],
      lastStepNumber: 0,
      status: "running",
    };
  }

  const runId = events[0].runId;
  const filteredEvents =
    upToStep !== undefined
      ? events.filter((e) => e.stepNumber === undefined || e.stepNumber <= upToStep)
      : events;

  const messages: LLMMessage[] = [];
  let lastStepNumber = 0;
  let status: ReconstructedState["status"] = "running";
  let pendingApproval: ReconstructedState["pendingApproval"] = undefined;
  let finalText: string | undefined = undefined;

  for (const event of filteredEvents) {
    if (event.stepNumber !== undefined && event.stepNumber > lastStepNumber) {
      lastStepNumber = event.stepNumber;
    }

    switch (event.type) {
      case "run_started": {
        if (event.payload.instructions) {
          messages.push({
            role: "system",
            content: event.payload.instructions,
          });
        }
        if (event.payload.initialMessages && event.payload.initialMessages.length > 0) {
          messages.push(...event.payload.initialMessages);
        }
        if (event.payload.prompt) {
          messages.push({
            role: "user",
            content: event.payload.prompt,
          });
        }
        break;
      }

      case "llm_call_completed": {
        const assistantMsg = event.payload.response.message;
        messages.push(assistantMsg);
        if (assistantMsg.content) {
          finalText = assistantMsg.content;
        }
        break;
      }

      case "approval_requested": {
        pendingApproval = event.payload.request;
        status = "paused";
        break;
      }

      case "approval_resolved": {
        pendingApproval = undefined;
        status = "running";
        break;
      }

      case "tool_call_executed": {
        const { toolName, toolCallId, result, error } = event.payload;
        const contentStr =
          error !== undefined
            ? error
            : typeof result === "string"
              ? result
              : JSON.stringify(result ?? "");

        messages.push({
          role: "tool",
          name: toolName,
          tool_call_id: toolCallId,
          content: contentStr,
        });
        break;
      }

      case "run_paused": {
        status = "paused";
        pendingApproval = event.payload.pendingApproval;
        break;
      }

      case "run_completed": {
        status = event.payload.status;
        finalText = event.payload.finalText;
        break;
      }

      case "run_failed": {
        status = "failed";
        break;
      }

      default:
        break;
    }
  }

  return {
    runId,
    messages,
    lastStepNumber,
    status,
    pendingApproval,
    finalText,
  };
}
