import type { z } from "zod";
import type { RiskLevel } from "./governance.js";
import type { Tool, ToolContext } from "./types.js";

export interface DefineToolConfig<TParams extends z.ZodTypeAny, TOutput> {
  name: string;
  description: string;
  parameters: TParams;
  riskLevel?: RiskLevel;
  requiresApproval?: (input: z.infer<TParams>, context?: ToolContext) => boolean | Promise<boolean>;
  execute: (input: z.infer<TParams>, context?: ToolContext) => Promise<TOutput> | TOutput;
}

export function defineTool<TParams extends z.ZodTypeAny, TOutput>(
  config: DefineToolConfig<TParams, TOutput>,
): Tool<TParams, TOutput> {
  return {
    name: config.name,
    description: config.description,
    parameters: config.parameters,
    riskLevel: config.riskLevel,
    requiresApproval: config.requiresApproval,
    execute: config.execute,
  };
}

export const createTool = defineTool;
export const defineToolWithRisk = defineTool;
