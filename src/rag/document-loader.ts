import * as fs from "node:fs";
import * as path from "node:path";
import type { VectorDocument, VectorStore } from "../memory/types.js";
import { parsePdfBuffer } from "../utils/pdf-parser.js";
import { recursiveTextSplitter, type TextSplitterOptions } from "./chunker.js";

export interface DocumentLoaderOptions extends TextSplitterOptions {
  /** Custom metadata key-value pairs attached to created vector documents */
  metadata?: Record<string, unknown>;
}

/**
 * Loads a single file (.pdf, .txt, .md, .json, .csv) and chunks it into VectorDocuments.
 */
export async function loadAndChunkDocument(
  filePath: string,
  options: DocumentLoaderOptions = {},
): Promise<VectorDocument[]> {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`DocumentLoader Error: File '${filePath}' does not exist.`);
  }

  const ext = path.extname(resolved).toLowerCase();
  const fileName = path.basename(resolved);
  let rawText = "";

  if (ext === ".pdf") {
    const buffer = fs.readFileSync(resolved);
    const parsed = await parsePdfBuffer(buffer);
    rawText = parsed.text;
  } else {
    rawText = fs.readFileSync(resolved, "utf-8");
  }

  if (!rawText.trim()) {
    return [];
  }

  const chunks = recursiveTextSplitter(rawText, options);

  const timestamp = Date.now().toString(36);

  return chunks.map((chunkText, index) => {
    const randomSuffix = Math.random().toString(36).substring(2, 7);
    return {
      id: `${fileName}_chunk_${index + 1}_${timestamp}_${randomSuffix}`,
      text: chunkText,
      metadata: {
        source: resolved,
        fileName,
        fileType: ext.replace(".", "") || "text",
        chunkIndex: index + 1,
        totalChunks: chunks.length,
        ...options.metadata,
      },
    };
  });
}

/**
 * Ingests one or more document file paths into a target VectorStore.
 */
export async function ingestDocumentsToVectorStore(
  filePaths: string | string[],
  vectorStore: VectorStore,
  options: DocumentLoaderOptions = {},
): Promise<{ totalDocuments: number; totalChunks: number; documentIds: string[] }> {
  const paths = Array.isArray(filePaths) ? filePaths : [filePaths];
  const allDocs: VectorDocument[] = [];

  for (const p of paths) {
    const docs = await loadAndChunkDocument(p, options);
    allDocs.push(...docs);
  }

  const documentIds = await vectorStore.addDocuments(allDocs);

  return {
    totalDocuments: paths.length,
    totalChunks: allDocs.length,
    documentIds,
  };
}
