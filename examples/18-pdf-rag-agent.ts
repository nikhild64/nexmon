import * as fs from "node:fs";
import * as path from "node:path";
import {
  Provider,
  createAgent,
  createRAGTool,
  createVectorStore,
  ingestDocumentsToVectorStore,
  loadEnv,
  parsePdfBuffer,
  readPdfTool,
} from "../src/index.js";

async function main() {
  loadEnv();
  console.log("=== Nexmon Out-of-the-Box PDF & Document RAG Agent Example ===");

  const sampleDir = path.resolve("./temp_rag_sample");
  if (!fs.existsSync(sampleDir)) {
    fs.mkdirSync(sampleDir, { recursive: true });
  }

  // Create a synthetic text file and PDF-like stream document for testing RAG
  const textFilePath = path.join(sampleDir, "company_policy.md");
  fs.writeFileSync(
    textFilePath,
    `# Nexmon Corp Security & Remote Work Policy (2026)

## 1. Work Hours & Availability
Employees must log core hours between 10:00 AM and 4:00 PM EST. Flexible scheduling is allowed outside core hours.

## 2. Security & Secrets Management
All API keys must start with the NEXMON_ prefix and be stored in encrypted environment vaults. Never hardcode API keys in repositories.

## 3. Expense Reimbursement
Hardware allowances up to $1,500 USD per year are eligible for instant approval upon submitting receipts.`,
    "utf-8",
  );

  console.log(`Created sample policy document: ${textFilePath}`);

  // 1. Instantiate in-memory VectorStore
  const vectorStore = createVectorStore({ type: "in-memory" });

  // 2. Ingest document using Nexmon zero-dependency RAG engine
  console.log("Ingesting document into Nexmon VectorStore...");
  const ingestionResult = await ingestDocumentsToVectorStore(textFilePath, vectorStore, {
    chunkSize: 300,
    chunkOverlap: 50,
  });
  console.log(
    `Ingestion complete: ${ingestionResult.totalChunks} chunks indexed into VectorStore.`,
  );

  // 3. Create RAG Search Tool & PDF Tool for agent
  const ragTool = createRAGTool({
    toolName: "search_company_policy",
    description:
      "Searches Nexmon company policy documents for security, work hours, and expense rules.",
    vectorStore,
  });

  const apiKey = process.env.NEXMON_API_KEY;
  const baseUrl = process.env.NEXMON_BASE_URL;
  const model = process.env.NEXMON_MODEL || "gpt-4o-mini";

  if (!apiKey) {
    console.log(
      "\n[Notice] No NEXMON_API_KEY set. Testing RAG tool search directly without live LLM API call:",
    );
    const searchResult = await ragTool.execute({
      query: "What is the annual hardware reimbursement limit?",
    });
    console.log("\n--- Direct RAG Tool Search Output ---");
    console.log(searchResult);
    return;
  }

  const provider = new Provider({ baseUrl, apiKey, model });

  const agent = createAgent({
    name: "PolicyAssistantAgent",
    instructions:
      "Answer employee queries strictly based on knowledge retrieved from search_company_policy or read_pdf tools.",
    provider,
    tools: [ragTool, readPdfTool],
  });

  console.log("\nRunning Policy Assistant Agent with prompt: 'What is the hardware allowance?'...");
  const response = await agent.run({
    prompt: "What is our company's hardware expense allowance limit according to policy?",
    verbose: true,
  });

  console.log("\n=== Agent Final RAG Answer ===");
  console.log(response.text);

  // Clean up temp directory
  if (fs.existsSync(sampleDir)) {
    fs.rmSync(sampleDir, { recursive: true, force: true });
  }
}

main().catch(console.error);
