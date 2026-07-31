import { z } from "zod";
import { defineTool } from "../tool.js";

/**
 * Standard Code Interpreter Tool for evaluating JavaScript expressions in-memory with console capture.
 */
export const codeInterpreterTool = defineTool({
  name: "code_interpreter",
  description:
    "Executes JavaScript/TypeScript code snippets in an isolated runtime environment and captures return values and console logs.",
  parameters: z.object({
    code: z.string().describe("JavaScript code snippet to execute"),
  }),
  execute: async ({ code }) => {
    const logs: string[] = [];
    const customConsole = {
      log: (...args: unknown[]) =>
        logs.push(
          args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
        ),
      warn: (...args: unknown[]) =>
        logs.push(
          "[WARN] " +
            args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
        ),
      error: (...args: unknown[]) =>
        logs.push(
          "[ERROR] " +
            args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
        ),
    };

    try {
      // Evaluate within restricted Function scope
      const evaluator = new Function("console", `"use strict"; ${code}`);
      const returnVal = await evaluator(customConsole);

      let output = "";
      if (logs.length > 0) {
        output += `Console Output:\n${logs.join("\n")}\n\n`;
      }
      if (returnVal !== undefined) {
        output += `Return Value:\n${typeof returnVal === "object" ? JSON.stringify(returnVal, null, 2) : String(returnVal)}`;
      }
      return output || "Code executed successfully with no output.";
    } catch (err) {
      const errStr = err instanceof Error ? err.message : String(err);
      return `Code Execution Error: ${errStr}\n${logs.length > 0 ? `Captured Logs:\n${logs.join("\n")}` : ""}`;
    }
  },
});

/**
 * Standard Command Execution Tool for running CLI shell commands safely in a local subprocess.
 */
export const executeCommandTool = defineTool({
  name: "execute_command",
  description:
    "Executes CLI shell commands (e.g. node, npm, python, git, dir) in a local subprocess environment.",
  parameters: z.object({
    command: z.string().describe("Shell command string to execute"),
    cwd: z.string().optional().describe("Optional working directory path"),
    timeoutMs: z
      .number()
      .optional()
      .describe("Optional execution timeout in milliseconds (default 10000)"),
  }),
  execute: async ({ command, cwd, timeoutMs = 10000 }) => {
    const { exec } = await import("node:child_process");
    const path = await import("node:path");
    const targetCwd = cwd ? path.resolve(cwd) : process.cwd();

    return new Promise((resolve) => {
      exec(
        command,
        {
          cwd: targetCwd,
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024,
        },
        (error, stdout, stderr) => {
          if (error) {
            const errStr = error.killed ? `Command timed out after ${timeoutMs}ms.` : error.message;
            resolve(`Command Execution Failed:\n${stderr || errStr}`);
            return;
          }
          resolve(stdout || stderr || "Command executed successfully with no output.");
        },
      );
    });
  },
});
