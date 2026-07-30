import * as fs from "node:fs";
import * as path from "node:path";
import { z } from "zod";
import { defineTool } from "../tool.js";

/**
 * Standard File Reading Tool.
 */
export const readFileTool = defineTool({
  name: "read_file",
  description: "Reads contents from a local file within workspace path.",
  parameters: z.object({
    filePath: z.string().describe("Absolute or workspace-relative path to file"),
    startLine: z.number().optional().describe("Optional 1-based start line number"),
    endLine: z.number().optional().describe("Optional 1-based end line number"),
  }),
  execute: async ({ filePath, startLine, endLine }) => {
    try {
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return `File Error: File '${filePath}' does not exist.`;
      }
      const raw = fs.readFileSync(resolved, "utf-8");
      const lines = raw.split("\n");

      if (startLine !== undefined || endLine !== undefined) {
        const start = (startLine ?? 1) - 1;
        const end = endLine ?? lines.length;
        return lines.slice(start, end).join("\n");
      }
      return raw.slice(0, 20000);
    } catch (err) {
      return `File Error: ${err instanceof Error ? err.message : String(err)}`;
    }
  },
});

/**
 * Standard File Writing Tool.
 */
export const writeFileTool = defineTool({
  name: "write_file",
  description: "Creates or overwrites a text file at specified target path.",
  parameters: z.object({
    filePath: z.string().describe("Absolute or workspace-relative target file path"),
    content: z.string().describe("Text content to write"),
  }),
  execute: async ({ filePath, content }) => {
    try {
      const resolved = path.resolve(filePath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, content, "utf-8");
      return `File '${filePath}' written successfully (${content.length} bytes).`;
    } catch (err) {
      return `Write Error: ${err instanceof Error ? err.message : String(err)}`;
    }
  },
});

/**
 * Standard Directory Listing Tool.
 */
export const listDirectoryTool = defineTool({
  name: "list_directory",
  description: "Lists files and subdirectories within a directory path.",
  parameters: z.object({
    directoryPath: z.string().describe("Target directory path"),
  }),
  execute: async ({ directoryPath }) => {
    try {
      const resolved = path.resolve(directoryPath);
      if (!fs.existsSync(resolved)) {
        return `Directory Error: Directory '${directoryPath}' does not exist.`;
      }
      const entries = fs.readdirSync(resolved, { withFileTypes: true });
      const summary = entries.map((e) => `${e.isDirectory() ? "[DIR]" : "[FILE]"} ${e.name}`);
      return summary.join("\n");
    } catch (err) {
      return `Directory Error: ${err instanceof Error ? err.message : String(err)}`;
    }
  },
});

export const fileSystemTools = [readFileTool, writeFileTool, listDirectoryTool];
