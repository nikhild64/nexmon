import assert from "node:assert";
import * as fs from "node:fs";
import { describe, it } from "node:test";
import {
  codeInterpreterTool,
  createSqlQueryTool,
  listDirectoryTool,
  readFileTool,
  systemTimeTool,
  writeFileTool,
} from "../src/index.js";

describe("Standard Built-in Tool Library", () => {
  describe("fileSystemTools", () => {
    it("writes and reads files with line filtering", async () => {
      const testPath = "./scratch/test_fs_tool.txt";
      const writeRes = await writeFileTool.execute({
        filePath: testPath,
        content: "Line 1\nLine 2\nLine 3",
      });

      assert.ok(writeRes.includes("written successfully"));
      assert.ok(fs.existsSync(testPath));

      const readRes = await readFileTool.execute({
        filePath: testPath,
        startLine: 2,
        endLine: 2,
      });

      assert.strictEqual(readRes, "Line 2");

      const dirRes = await listDirectoryTool.execute({
        directoryPath: "./scratch",
      });
      assert.ok(dirRes.includes("test_fs_tool.txt"));
    });
  });

  describe("codeInterpreterTool", () => {
    it("evaluates JS code and captures console logs and return value", async () => {
      const result = await codeInterpreterTool.execute({
        code: `
          console.log("hello world");
          return 5 * 10;
        `,
      });

      assert.ok(result.includes("hello world"));
      assert.ok(result.includes("50"));
    });
  });

  describe("systemTimeTool", () => {
    it("returns current system timestamp and ISO date", async () => {
      const res = await systemTimeTool.execute({});
      const parsed = JSON.parse(res);
      assert.ok(parsed.iso);
      assert.ok(parsed.formatted);
      assert.ok(typeof parsed.timestamp === "number");
    });
  });

  describe("sqlQueryTool", () => {
    it("queries database using custom handler", async () => {
      const customSqlTool = createSqlQueryTool({
        query: async (sql, params) => [
          { id: 1, name: "Alice" },
          { id: 2, name: "Bob" },
        ],
      });

      const res = await customSqlTool.execute({ sql: "SELECT * FROM users" });
      const parsed = JSON.parse(res);
      assert.strictEqual(parsed.length, 2);
      assert.strictEqual(parsed[0].name, "Alice");
    });
  });
});
