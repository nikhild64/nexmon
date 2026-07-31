import type { z } from "zod";
import type { LLMToolDefinition } from "../providers/base.js";
import type { RiskLevel } from "./governance.js";

import type { SecurityContext } from "../security/types.js";

export interface ToolContext<TContext = Record<string, unknown>> {
  agentName?: string;
  stepNumber?: number;
  securityContext?: SecurityContext;
  context?: TContext;
  [key: string]: unknown;
}

export interface Tool<
  // biome-ignore lint/suspicious/noExplicitAny: Required for heterogeneous Tool collections
  TParams extends z.ZodTypeAny = any,
  // biome-ignore lint/suspicious/noExplicitAny: Required for heterogeneous Tool collections
  TOutput = any,
  TContext = Record<string, unknown>,
> {
  name: string;
  description: string;
  parameters: TParams;
  riskLevel?: RiskLevel;
  requiresApproval?: (
    input: z.infer<TParams>,
    context?: ToolContext<TContext>,
  ) => boolean | Promise<boolean>;
  execute(input: z.infer<TParams>, context?: ToolContext<TContext>): Promise<TOutput> | TOutput;
}

/**
 * Converts a Zod schema to an OpenAI-compatible JSON Schema object.
 */
export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const def = (schema as unknown as { _def: Record<string, unknown> })._def;
  if (!def) return { type: "object", properties: {} };

  const typeName = def.typeName as string;
  const description =
    (schema as { description?: string }).description || (def.description as string);

  let result: Record<string, unknown> = {};

  switch (typeName) {
    case "ZodString":
      result = { type: "string" };
      break;
    case "ZodNumber":
      result = { type: "number" };
      break;
    case "ZodBoolean":
      result = { type: "boolean" };
      break;
    case "ZodArray": {
      const typeDef = def as { type: z.ZodTypeAny };
      result = {
        type: "array",
        items: zodToJsonSchema(typeDef.type),
      };
      break;
    }
    case "ZodEnum": {
      const enumDef = def as { values: string[] };
      result = {
        type: "string",
        enum: enumDef.values,
      };
      break;
    }
    case "ZodNativeEnum": {
      const nativeDef = def as { values: Record<string, string | number> };
      result = {
        type: "string",
        enum: Object.values(nativeDef.values),
      };
      break;
    }
    case "ZodOptional":
    case "ZodNullable": {
      const innerDef = def as { innerType: z.ZodTypeAny };
      return zodToJsonSchema(innerDef.innerType);
    }
    case "ZodDefault": {
      const defaultDef = def as { innerType: z.ZodTypeAny };
      return zodToJsonSchema(defaultDef.innerType);
    }
    case "ZodObject": {
      const objDef = def as { shape: () => Record<string, z.ZodTypeAny> };
      const shape = typeof objDef.shape === "function" ? objDef.shape() : objDef.shape;
      const properties: Record<string, unknown> = {};
      const required: string[] = [];

      for (const [key, propSchema] of Object.entries(shape || {})) {
        properties[key] = zodToJsonSchema(propSchema);
        const propDef = (propSchema as unknown as { _def: { typeName?: string } })._def;
        if (propDef?.typeName !== "ZodOptional" && propDef?.typeName !== "ZodDefault") {
          required.push(key);
        }
      }

      result = {
        type: "object",
        properties,
        ...(required.length > 0 ? { required } : {}),
      };
      break;
    }
    default:
      result = { type: "string" };
      break;
  }

  if (description) {
    result.description = description;
  }

  return result;
}

// biome-ignore lint/suspicious/noExplicitAny: Required for heterogeneous Tool definitions
export function toolToOpenAIFunction(tool: Tool<any, any>): LLMToolDefinition {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: zodToJsonSchema(tool.parameters),
    },
  };
}
