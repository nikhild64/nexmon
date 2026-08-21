import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

export * from "./core/index.js";
export * from "./events/index.js";
export * from "./fleet/index.js";
export * from "./graph/index.js";
export * from "./mcp/index.js";
export * from "./memory/index.js";
export * from "./providers/index.js";
export * from "./telemetry/index.js";
export * from "./tools/index.js";
export * from "./security/index.js";
export * from "./rag/index.js";

export * from "./utils/env.js";
export * from "./utils/logger.js";
export * from "./cli/generator.js";
export * from "./cli/server.js";
export { z } from "zod";

export const VERSION = pkg.version;
