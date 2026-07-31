import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import {
  createRAGTool,
  createVectorStore,
  ingestDocumentsToVectorStore,
  loadAndChunkDocument,
  parsePdfBuffer,
  readPdfTool,
  recursiveTextSplitter,
  registerPdfParserAdapter,
} from "../src/index.js";

test("RAG Chunker - recursiveTextSplitter splits text into overlapping chunks", () => {
  const text = "Paragraph 1 line A.\n\nParagraph 2 line B.\n\nParagraph 3 line C.";
  const chunks = recursiveTextSplitter(text, { chunkSize: 30, chunkOverlap: 5 });

  assert.ok(chunks.length >= 2, "Expected multiple chunks created");
  assert.ok(chunks[0].includes("Paragraph 1"), "First chunk contains start of text");
});

test("RAG Chunker - handles chunkOverlap >= chunkSize safely without infinite loops", () => {
  const text = "A".repeat(500);
  // Passing chunkOverlap >= chunkSize
  const chunks = recursiveTextSplitter(text, { chunkSize: 50, chunkOverlap: 100 });

  assert.ok(chunks.length > 0, "Chunks were created without hanging in infinite loop");
  assert.ok(chunks[0].length <= 50, "Chunk size respected bound");
});

test("PDF Parser - parsePdfBuffer extracts text streams and unescapes PDF parentheses", async () => {
  const pdfBinary = `%PDF-1.4
1 0 obj
<< /Type /Page /Contents 2 0 R >>
endobj
2 0 obj
<< /Length 50 >>
stream
BT
/F1 12 Tf
72 712 Td
(Hello \\(Nexmon\\) PDF RAG) Tj
ET
endstream
endobj
xref
trailer
<< /Root 1 0 R >>
%%EOF`;

  const buffer = Buffer.from(pdfBinary, "binary");
  const result = await parsePdfBuffer(buffer);

  assert.ok(
    result.text.includes("Hello (Nexmon) PDF RAG"),
    "PDF parser extracted and unescaped (Nexmon)",
  );
  assert.strictEqual(result.pages.length, 1);
});

test("PDF Parser - registerPdfParserAdapter overrides custom parser", async () => {
  registerPdfParserAdapter(async () => ({
    text: "Custom Adapter Text Output",
    pages: ["Custom Adapter Text Output"],
  }));

  const result = await parsePdfBuffer(Buffer.from("dummy"));
  assert.strictEqual(result.text, "Custom Adapter Text Output");

  // Reset adapter safely
  registerPdfParserAdapter(null);
});

test("RAG Tool - handles concurrent execute calls without duplicating document ingestion", async () => {
  const testFile = path.resolve("./temp_concurrent_doc.md");
  fs.writeFileSync(testFile, "Unique concurrent content for RAG search testing", "utf-8");

  try {
    const vectorStore = createVectorStore({ type: "in-memory" });
    const ragTool = createRAGTool({
      toolName: "concurrent_rag",
      vectorStore,
      documentPaths: [testFile],
    });

    // Execute multiple queries concurrently
    await Promise.all([
      ragTool.execute({ query: "concurrent content" }),
      ragTool.execute({ query: "testing" }),
      ragTool.execute({ query: "search" }),
    ]);

    // Check retrieved documents count in vectorStore
    const docs = await vectorStore.similaritySearch("concurrent content", 10);
    assert.strictEqual(
      docs.length,
      1,
      "Document was ingested exactly once despite concurrent calls",
    );
  } finally {
    if (fs.existsSync(testFile)) {
      fs.unlinkSync(testFile);
    }
  }
});

test("readPdfTool - handles directory path input gracefully", async () => {
  const dirPath = path.resolve("./src");
  const result = await readPdfTool.execute({ filePath: dirPath });

  assert.ok(typeof result === "string");
  assert.ok(
    result.includes("is a directory"),
    "Tool returned user-friendly error for directory input",
  );
});

test("Document Loader & Vector RAG Tool Workflow", async () => {
  const testFile = path.resolve("./temp_test_doc.md");
  fs.writeFileSync(
    testFile,
    "# Nexmon Technical Spec\n\nNexmon features zero-dependency memory stores, governance, and event sourcing. Built-in RAG supports PDF files out of the box.",
    "utf-8",
  );

  try {
    const docs = await loadAndChunkDocument(testFile, { chunkSize: 100 });
    assert.ok(docs.length > 0, "Document loaded and chunked");
    assert.strictEqual(docs[0].metadata?.fileName, "temp_test_doc.md");

    const vectorStore = createVectorStore({ type: "in-memory" });
    await ingestDocumentsToVectorStore(testFile, vectorStore);

    const ragTool = createRAGTool({
      toolName: "test_rag_search",
      vectorStore,
    });

    const searchResult = await ragTool.execute({ query: "PDF files out of the box" });
    assert.ok(typeof searchResult === "string", "RAG Tool returned string output");
    assert.ok(searchResult.includes("Nexmon"), "RAG Tool retrieved document snippet");
  } finally {
    if (fs.existsSync(testFile)) {
      fs.unlinkSync(testFile);
    }
  }
});
