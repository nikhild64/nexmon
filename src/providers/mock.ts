import type { LLMMessage, LLMProvider, LLMResponse } from "./base.js";

export class MockLLMProvider implements LLMProvider {
  name = "mock";
  model = "mock-model";
  private responses: LLMResponse[];
  private callCount = 0;

  constructor(responses: LLMResponse[] = []) {
    this.responses = responses;
  }

  async generate(): Promise<LLMResponse> {
    const res = this.responses[this.callCount];
    this.callCount++;
    if (!res) {
      return {
        message: { role: "assistant", content: "Default mock completion." },
        finish_reason: "stop",
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          total_tokens: 15,
        },
      };
    }
    if (!res.usage) {
      res.usage = {
        prompt_tokens: 10,
        completion_tokens: 5,
        total_tokens: 15,
      };
    }
    return res;
  }

  async *stream(): AsyncIterable<{
    delta: { role?: "system" | "user" | "assistant" | "tool"; content?: string };
    finish_reason?: string | null;
  }> {
    const res = await this.generate();
    yield {
      delta: { role: "assistant", content: res.message.content ?? undefined },
      finish_reason: res.finish_reason,
    };
  }
}
