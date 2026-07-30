import type { Tool, ToolContext } from "../tools/types.js";
import type { SecurityContext } from "./types.js";

export interface ScopedToolOptions {
  requiredRoles?: string[];
  requiredScopes?: string[];
}

/**
 * Checks whether a given SecurityContext satisfies the required roles and scopes.
 */
export function evaluateRoleAccess(
  context?: SecurityContext,
  requiredRoles: string[] = [],
  requiredScopes: string[] = [],
): { allowed: boolean; reason?: string } {
  if (!context) {
    if (requiredRoles.length > 0 || requiredScopes.length > 0) {
      return {
        allowed: false,
        reason: "No SecurityContext provided, but required roles or scopes are specified.",
      };
    }
    return { allowed: true };
  }

  // 1. Verify Roles
  if (requiredRoles.length > 0) {
    const userRoles = context.roles || [];
    const hasRole = requiredRoles.some((role) => userRoles.includes(role));
    if (!hasRole) {
      return {
        allowed: false,
        reason: `User missing required role(s): [${requiredRoles.join(", ")}]. Active user roles: [${userRoles.join(", ")}]`,
      };
    }
  }

  // 2. Verify Scopes
  if (requiredScopes.length > 0) {
    const userScopes = context.scopes || [];
    const hasScope = requiredScopes.every((scope) => userScopes.includes(scope));
    if (!hasScope) {
      return {
        allowed: false,
        reason: `User missing required scope(s): [${requiredScopes.join(", ")}]. Active user scopes: [${userScopes.join(", ")}]`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Wraps a native Nexmon tool with explicit RBAC role and scope enforcement.
 */
export function createScopedTool<TParams extends import("zod").ZodTypeAny, TOutput>(
  tool: Tool<TParams, TOutput>,
  options: ScopedToolOptions,
): Tool<TParams, TOutput> {
  const requiredRoles = options.requiredRoles || [];
  const requiredScopes = options.requiredScopes || [];

  return {
    ...tool,
    async execute(input: import("zod").infer<TParams>, context?: ToolContext): Promise<TOutput> {
      const securityCtx = context?.securityContext as SecurityContext | undefined;
      const access = evaluateRoleAccess(securityCtx, requiredRoles, requiredScopes);

      if (!access.allowed) {
        throw new Error(
          `Security Exception: Access denied for tool '${tool.name}'. Reason: ${access.reason}`,
        );
      }

      return tool.execute(input, context);
    },
  };
}
