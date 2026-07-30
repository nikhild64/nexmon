import type { CostEstimate, ModelPricing } from "./types.js";

/**
 * Built-in model pricing table (prices in USD per 1,000 tokens).
 * Based on published API pricing for standard tiers.
 */
const MODEL_PRICING_REGISTRY = new Map<string, ModelPricing>([
  // OpenAI
  ["gpt-4o", { promptPricePer1k: 0.0025, completionPricePer1k: 0.01 }],
  ["gpt-4o-mini", { promptPricePer1k: 0.00015, completionPricePer1k: 0.0006 }],
  ["gpt-4-turbo", { promptPricePer1k: 0.01, completionPricePer1k: 0.03 }],
  ["gpt-3.5-turbo", { promptPricePer1k: 0.0005, completionPricePer1k: 0.0015 }],
  ["o1", { promptPricePer1k: 0.015, completionPricePer1k: 0.06 }],
  ["o3-mini", { promptPricePer1k: 0.0011, completionPricePer1k: 0.0044 }],

  // Anthropic
  ["claude-3-5-sonnet", { promptPricePer1k: 0.003, completionPricePer1k: 0.015 }],
  ["claude-3-5-haiku", { promptPricePer1k: 0.0008, completionPricePer1k: 0.004 }],
  ["claude-3-opus", { promptPricePer1k: 0.015, completionPricePer1k: 0.075 }],

  // DeepSeek
  ["deepseek-chat", { promptPricePer1k: 0.00055, completionPricePer1k: 0.00219 }],
  ["deepseek-coder", { promptPricePer1k: 0.00055, completionPricePer1k: 0.00219 }],
  ["deepseek-r1", { promptPricePer1k: 0.00055, completionPricePer1k: 0.00219 }],

  // Google Gemini
  ["gemini-1.5-pro", { promptPricePer1k: 0.00125, completionPricePer1k: 0.005 }],
  ["gemini-1.5-flash", { promptPricePer1k: 0.000075, completionPricePer1k: 0.0003 }],
  ["gemini-2.0-flash", { promptPricePer1k: 0.0001, completionPricePer1k: 0.0004 }],

  // Local / Self-Hosted Models
  ["ollama", { promptPricePer1k: 0.0, completionPricePer1k: 0.0 }],
]);

/**
 * Registers custom model pricing rates or overrides existing defaults.
 * @param modelName Model identifier string (e.g. "my-custom-model" or "gpt-4o")
 * @param promptPricePer1k Price in USD per 1,000 prompt/input tokens
 * @param completionPricePer1k Price in USD per 1,000 completion/output tokens
 */
export function registerModelPricing(
  modelName: string,
  promptPricePer1k: number,
  completionPricePer1k: number,
): void {
  MODEL_PRICING_REGISTRY.set(modelName.toLowerCase(), {
    promptPricePer1k,
    completionPricePer1k,
  });
}

/**
 * Retrieves the pricing rates for a given model, matching exact key or prefix fallback.
 */
export function getModelPricing(modelName: string): ModelPricing {
  const normalized = (modelName || "unknown").toLowerCase();

  const exactMatch = MODEL_PRICING_REGISTRY.get(normalized);
  if (exactMatch) {
    return exactMatch;
  }

  // Prefix matching for model variants (e.g. gpt-4o-2024-08-06 -> gpt-4o)
  for (const [key, pricing] of MODEL_PRICING_REGISTRY.entries()) {
    if (normalized.startsWith(key)) {
      return pricing;
    }
  }

  // Local or unknown fallback defaults to zero
  if (
    normalized.includes("ollama") ||
    normalized.includes("local") ||
    normalized.includes("vllm")
  ) {
    return { promptPricePer1k: 0, completionPricePer1k: 0 };
  }

  // Default fallback for unrecognized models (using gpt-4o-mini rate as a baseline estimate)
  return { promptPricePer1k: 0.00015, completionPricePer1k: 0.0006 };
}

/**
 * Calculates estimated USD cost for a given model and token usage.
 */
export function calculateCost(
  model: string,
  usage: { prompt_tokens?: number; completion_tokens?: number },
): CostEstimate {
  const promptTokens = usage.prompt_tokens || 0;
  const completionTokens = usage.completion_tokens || 0;

  const pricing = getModelPricing(model);

  const promptCostUsd = (promptTokens / 1000) * pricing.promptPricePer1k;
  const completionCostUsd = (completionTokens / 1000) * pricing.completionPricePer1k;
  const totalCostUsd = promptCostUsd + completionCostUsd;

  return {
    promptCostUsd: Number(promptCostUsd.toFixed(6)),
    completionCostUsd: Number(completionCostUsd.toFixed(6)),
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    currency: "USD",
  };
}
