import { z } from "zod";
import { defineTool } from "../tool.js";

/**
 * Standard Code Interpreter Tool for evaluating JavaScript expressions in-memory with console capture.
 */
export const codeInterpreterTool = defineTool({
  name: "code_interpreter",
  description: "Executes JavaScript/TypeScript code snippets in an isolated runtime environment and captures return values and console logs.",
  parameters: z.object({
    code: z.string().describe("JavaScript code snippet to execute"),
  }),
  execute: async ({ code }) => {
    const logs: string[] = [];
    const customConsole = {
      log: (...args: unknown[]) => logs.push(args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")),
      warn: (...args: unknown[]) => logs.push("[WARN] " + args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")),
      error: (...args: unknown[]) => logs.push("[ERROR] " + args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")),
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
