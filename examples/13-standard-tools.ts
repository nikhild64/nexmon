import {
  codeInterpreterTool,
  httpFetchTool,
  listDirectoryTool,
  readFileTool,
  writeFileTool,
} from "../src/index.js";

async function main() {
  console.log("=== Nexmon Example 13: Standard Built-in Tool Library ===\n");

  // 1. Code Interpreter Tool
  console.log("--> 1. Code Interpreter Tool Execution:");
  const codeResult = await codeInterpreterTool.execute({
    code: `
      console.log("Calculating fibonacci sequence...");
      function fib(n) { return n <= 1 ? n : fib(n-1) + fib(n-2); }
      return fib(10);
    `,
  });
  console.log("    Code Output:\n" + codeResult);

  // 2. File System Tools
  console.log("\n--> 2. File System Tools Execution:");
  const testFilePath = "./scratch/sample_output.txt";

  const writeRes = await writeFileTool.execute({
    filePath: testFilePath,
    content:
      "Line 1: Nexmon AI Agent SDK\nLine 2: Built-in File System Tool\nLine 3: Production Ready",
  });
  console.log("    Write Result:", writeRes);

  const readRes = await readFileTool.execute({
    filePath: testFilePath,
    startLine: 1,
    endLine: 2,
  });
  console.log("    Read Result (Lines 1-2):\n" + readRes);

  const dirRes = await listDirectoryTool.execute({
    directoryPath: "./scratch",
  });
  console.log("    Directory Listing (./scratch):\n" + dirRes);

  // 3. HTTP Fetch Tool
  console.log("\n--> 3. HTTP Fetch & HTML Sanitizer Tool Execution:");
  const fetchRes = await httpFetchTool.execute({
    url: "https://httpbin.org/get",
    method: "GET",
  });
  console.log("    HTTP Response Sample:\n" + String(fetchRes).slice(0, 300) + "...");

  console.log("\n=== Standard Tool Library Demonstration Completed Successfully ===");
}

main().catch((err) => {
  console.error("Unhandled Error in Example:", err);
  process.exit(1);
});
