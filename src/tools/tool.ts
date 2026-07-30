import type { z } from "zod";
import type { Tool, ToolContext } from "./types.js";

export interface DefineToolConfig<TParams extends z.ZodTypeAny, TOutput> {
  name: string;
  description: string;
  parameters: TParams;
  execute: (input: z.infer<TParams>, context?: ToolContext) => Promise<TOutput> | TOutput;
}

export function defineTool<TParams extends z.ZodTypeAny, TOutput>(
  config: DefineToolConfig<TParams, TOutput>,
): Tool<TParams, TOutput> {
  return {
    name: config.name,
    description: config.description,
    parameters: config.parameters,
    execute: config.execute,
  };
}
