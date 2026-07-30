import fs from "node:fs";
import path from "node:path";

/**
 * Automatically loads key-value pairs from .env.local and .env files into process.env if not already set.
 */
export function loadEnv(dir: string = process.cwd()): void {
  if (typeof process === "undefined" || !process.env) return;

  const envFiles = [".env.local", ".env"];
  for (const file of envFiles) {
    const filePath = path.join(dir, file);
    if (fs.existsSync?.(filePath)) {
      try {
        const content = fs.readFileSync(filePath, "utf-8");
        for (const line of content.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const eqIdx = trimmed.indexOf("=");
          if (eqIdx > 0) {
            const key = trimmed.slice(0, eqIdx).trim();
            let val = trimmed.slice(eqIdx + 1).trim();
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1);
            }
            if (key && !process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch {
        // Safe fallback if filesystem access is restricted
      }
    }
  }
}
