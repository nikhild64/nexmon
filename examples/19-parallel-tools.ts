import { z } from "zod";
import { Provider, createAgent, defineTool, loadEnv } from "../src/index.js";

const fetchStockPrice = defineTool({
  name: "fetch_stock_price",
  description: "Fetches price for a stock ticker symbol",
  parameters: z.object({ symbol: z.string() }),
  execute: async ({ symbol }) => {
    await new Promise((res) => setTimeout(res, 500)); // Simulate 500ms API call
    return { symbol, price: Math.floor(Math.random() * 500) + 100 };
  },
});

const fetchCryptoPrice = defineTool({
  name: "fetch_crypto_price",
  description: "Fetches price for a cryptocurrency coin",
  parameters: z.object({ coin: z.string() }),
  execute: async ({ coin }) => {
    await new Promise((res) => setTimeout(res, 500)); // Simulate 500ms API call
    return { coin, priceUsd: Math.floor(Math.random() * 60000) + 2000 };
  },
});

async function main() {
  loadEnv();
  console.log("=== Nexmon Example 19: Parallel Tool Execution ===");

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "[Notice] No NEXMON_API_KEY set. Parallel execution is enabled by default in Nexmon.",
    );
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "MarketAssistant",
    instructions: "Fetch stock and crypto prices simultaneously using the tools.",
    provider,
    tools: [fetchStockPrice, fetchCryptoPrice],
    parallelToolExecution: true, // Concurrent Promise.allSettled execution
  });

  const startTime = Date.now();
  const result = await agent.run({
    prompt: "Fetch the stock price for AAPL and crypto price for BTC at the same time.",
    verbose: true,
  });

  console.log(`\nExecution Completed in ${Date.now() - startTime}ms`);
  console.log("\nAgent Response:\n", result.text);
}

main().catch(console.error);
