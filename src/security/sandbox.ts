import { execFile } from "node:child_process";
import * as path from "node:path";
import type { SandboxOptions, SandboxResult } from "./types.js";

/**
 * LocalSubprocessSandbox executes shell/script commands in a isolated subprocess with timeout, buffer, and env safeguards.
 */
export class LocalSubprocessSandbox {
  /**
   * Safely executes an executable file or CLI command in an isolated child process.
   */
  static async executeCommand(
    command: string,
    args: string[] = [],
    options: SandboxOptions = {},
  ): Promise<SandboxResult> {
    const timeoutMs = options.timeoutMs ?? 10000;
    const maxBuffer = options.maxBufferBytes ?? 1024 * 1024; // 1MB default
    const cwd = options.cwdBoundary ? path.resolve(options.cwdBoundary) : process.cwd();

    // Sanitize environment variables to prevent secret leakage
    const sanitizedEnv: Record<string, string> = {
      PATH: process.env.PATH || "",
      HOME: process.env.HOME || process.env.USERPROFILE || "",
      TMP: process.env.TMP || process.env.TEMP || "/tmp",
    };

    if (options.allowedEnvKeys && options.allowedEnvKeys.length > 0) {
      for (const key of options.allowedEnvKeys) {
        if (process.env[key] !== undefined) {
          sanitizedEnv[key] = process.env[key] as string;
        }
      }
    }

    const startTime = Date.now();

    return new Promise<SandboxResult>((resolve) => {
      execFile(
        command,
        args,
        {
          cwd,
          timeout: timeoutMs,
          maxBuffer,
          env: sanitizedEnv,
        },
        (error, stdout, stderr) => {
          const durationMs = Date.now() - startTime;

          if (error) {
            const isTimeout = error.killed && error.signal === "SIGTERM";
            const exitCode = error.code && typeof error.code === "number" ? error.code : 1;
            const errStr = isTimeout
              ? `Sandbox Execution Error: Command timed out after ${timeoutMs}ms.`
              : error.message;

            resolve({
              stdout: stdout || "",
              stderr: (stderr || "") + (stderr ? "\n" : "") + errStr,
              exitCode,
              durationMs,
            });
            return;
          }

          resolve({
            stdout: stdout || "",
            stderr: stderr || "",
            exitCode: 0,
            durationMs,
          });
        },
      );
    });
  }
}
