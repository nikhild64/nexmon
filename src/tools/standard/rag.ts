import * as fs from "node:fs";
import * as path from "node:path";
import { z } from "zod";
import type { VectorStore } from "../../memory/types.js";
import { InMemoryVectorStore } from "../../memory/vector-store.js";
import { ingestDocumentsToVectorStore, loadAndChunkDocument } from "../../rag/document-loader.js";
import { parsePdfBuffer } from "../../utils/pdf-parser.js";
import { defineTool } from "../tool.js";
import type { Tool } from "../types.js";

export interface CreateRAGToolOptions {
  /** Name of the tool exposed to agent. Default: 'search_knowledge_base' */
  toolName?: string;
  /** Description of the tool exposed to agent */
  description?: string;
  /** Pre-configured VectorStore instance. Default: InMemoryVectorStore */
  vectorStore?: VectorStore;
  /** Initial file paths (.pdf, .txt, .md, .json) to ingest automatically */
  documentPaths?: string[];
  /** Maximum top K results to return per query. Default: 3 */
  topK?: number;
}

/**
 * Creates an out-of-the-box governed RAG Search Tool for agents.
 */
export function createRAGTool(options: CreateRAGToolOptions = {}): Tool {
  const toolName = options.toolName ?? "search_knowledge_base";
  const description =
    options.description ??
    "Searches the knowledge base and ingested documents (PDFs, text files) for semantic answer context.";
  const vectorStore = options.vectorStore ?? new InMemoryVectorStore();
  const topK = options.topK ?? 3;

  let ingestPromise: Promise<void> | null = null;

  const ensureIngested = async () => {
    if (!options.documentPaths || options.documentPaths.length === 0) return;
    if (!ingestPromise) {
      ingestPromise = (async () => {
        await ingestDocumentsToVectorStore(options.documentPaths!, vectorStore);
      })();
    }
    await ingestPromise;
  };

  return defineTool({
    name: toolName,
    description,
    riskLevel: "LOW",
    parameters: z.object({
      query: z.string().describe("Semantic question or search topic to look up in the documents"),
      k: z.number().optional().describe("Optional number of context chunks to retrieve"),
    }),
    execute: async ({ query, k }) => {
      try {
        await ensureIngested();
        const results = await vectorStore.similaritySearch(query, k ?? topK);

        if (results.length === 0) {
          return "No relevant context found in knowledge base.";
        }

        return results
          .map(
            (r, index) =>
              `[Result ${index + 1} | Source: ${r.document.metadata?.fileName ?? "unknown"} | Score: ${r.score.toFixed(2)}]\n${r.document.text}`,
          )
          .join("\n\n---\n\n");
      } catch (err) {
        return `RAG Tool Error: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });
}

/**
 * Standard tool to inspect and extract text from local PDF files directly.
 */
export const readPdfTool = defineTool({
  name: "read_pdf",
  description: "Reads and extracts readable text from a local PDF document.",
  riskLevel: "LOW",
  parameters: z.object({
    filePath: z.string().describe("Absolute or workspace-relative path to PDF file"),
    startPage: z.number().optional().describe("Optional 1-based start page number"),
    endPage: z.number().optional().describe("Optional 1-based end page number"),
  }),
  execute: async ({ filePath, startPage, endPage }) => {
    try {
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return `PDF Error: File '${filePath}' does not exist.`;
      }
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        return `PDF Error: Target path '${filePath}' is a directory, not a file.`;
      }
      const buffer = fs.readFileSync(resolved);
      const parsed = await parsePdfBuffer(buffer);

      if (!parsed.pages.length || !parsed.text.trim()) {
        return `PDF Notice: PDF '${filePath}' was processed but contained no extracted text streams.`;
      }

      if (startPage !== undefined || endPage !== undefined) {
        const start = (startPage ?? 1) - 1;
        const end = endPage ?? parsed.pages.length;
        const selected = parsed.pages.slice(start, end);
        return selected.map((p, i) => `--- Page ${start + i + 1} ---\n${p}`).join("\n\n");
      }

      return parsed.text.slice(0, 15000);
    } catch (err) {
      return `PDF Error: ${err instanceof Error ? err.message : String(err)}`;
    }
  },
});
