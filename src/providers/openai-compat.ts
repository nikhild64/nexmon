import type {
  LLMGenerateOptions,
  LLMMessage,
  LLMProvider,
  LLMResponse,
  LLMStreamChunk,
} from "./base.js";

import { loadEnv } from "../utils/env.js";

export interface ProviderOptions {
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  customHeaders?: Record<string, string>;
  fetch?: typeof fetch;
}

export class Provider implements LLMProvider {
  public readonly name = "openai-compatible";
  public readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly customHeaders: Record<string, string>;
  private readonly fetchFn: typeof fetch;
  private static envLoaded = false;

  private static ensureEnvLoaded(): void {
    if (!Provider.envLoaded) {
      loadEnv();
      Provider.envLoaded = true;
    }
  }

  constructor(options: ProviderOptions = {}) {
    Provider.ensureEnvLoaded();
    this.model = options.model || process.env.NEXMON_MODEL || "gpt-4o-mini";
    const rawBaseUrl =
      options.baseUrl || process.env.NEXMON_BASE_URL || "https://api.openai.com/v1";
    this.baseUrl = rawBaseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey || process.env.NEXMON_API_KEY;
    this.customHeaders = options.customHeaders || {};
    this.fetchFn = options.fetch || globalThis.fetch;
  }

  private getEndpointUrl(): string {
    if (this.baseUrl.endsWith("/chat/completions")) {
      return this.baseUrl;
    }
    return `${this.baseUrl}/chat/completions`;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...this.customHeaders,
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  private formatMessages(messages: LLMMessage[]): Array<Record<string, unknown>> {
    return messages.map((msg) => {
      const formatted: Record<string, unknown> = {
        role: msg.role,
      };
      if (msg.content !== undefined) formatted.content = msg.content;
      if (msg.name !== undefined) formatted.name = msg.name;
      if (msg.tool_call_id !== undefined) formatted.tool_call_id = msg.tool_call_id;
      if (msg.tool_calls !== undefined) formatted.tool_calls = msg.tool_calls;
      return formatted;
    });
  }

  async generate(options: LLMGenerateOptions): Promise<LLMResponse> {
    const url = this.getEndpointUrl();
    const headers = this.getHeaders();
    const body = JSON.stringify({
      model: this.model,
      messages: this.formatMessages(options.messages),
      ...(options.tools && options.tools.length > 0 ? { tools: options.tools } : {}),
      ...(options.tool_choice ? { tool_choice: options.tool_choice } : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.max_tokens !== undefined ? { max_tokens: options.max_tokens } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    });

    const response = await this.fetchFn(url, {
      method: "POST",
      headers,
      body,
      signal: options.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `LLM Provider request failed [${response.status} ${response.statusText}]: ${errorText}`,
      );
    }

    const json = (await response.json()) as {
      choices?: Array<{
        message?: LLMMessage;
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      };
    };

    const choice = json.choices?.[0];
    if (!choice || !choice.message) {
      throw new Error("Invalid response structure from LLM provider: missing choices[0].message");
    }

    return {
      message: choice.message,
      finish_reason: choice.finish_reason || "stop",
      usage: json.usage,
    };
  }

  async *stream(options: LLMGenerateOptions): AsyncIterable<LLMStreamChunk> {
    const url = this.getEndpointUrl();
    const headers = this.getHeaders();
    const body = JSON.stringify({
      model: this.model,
      messages: this.formatMessages(options.messages),
      stream: true,
      ...(options.tools && options.tools.length > 0 ? { tools: options.tools } : {}),
      ...(options.tool_choice ? { tool_choice: options.tool_choice } : {}),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.max_tokens !== undefined ? { max_tokens: options.max_tokens } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    });

    const response = await this.fetchFn(url, {
      method: "POST",
      headers,
      body,
      signal: options.signal,
    });

    if (!response.ok || !response.body) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `LLM Provider stream request failed [${response.status} ${response.statusText}]: ${errorText}`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === "[DONE]") return;

          try {
            const parsed = JSON.parse(dataStr) as {
              choices?: Array<{
                delta?: LLMStreamChunk["delta"];
                finish_reason?: string | null;
              }>;
            };
            const choice = parsed.choices?.[0];
            if (choice?.delta) {
              yield {
                delta: choice.delta,
                finish_reason: choice.finish_reason ?? null,
              };
            }
          } catch {
            // Ignore incomplete SSE json chunks
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}

export { Provider as OpenAIProvider };
