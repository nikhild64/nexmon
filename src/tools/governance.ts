import type { Tool, ToolContext } from "./types.js";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export const RiskLevel = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL",
} as const;

export const RISK_LEVEL_WEIGHTS: Record<RiskLevel, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export interface GovernancePolicy {
  minApprovalRiskLevel?: RiskLevel;
  blockedRiskLevel?: RiskLevel;
}

export interface GovernanceEvaluation {
  requiresApproval: boolean;
  isBlocked: boolean;
  reason?: string;
  riskLevel: RiskLevel;
}

export async function evaluateToolGovernance(
  tool: Tool,
  input: unknown,
  context?: ToolContext,
  policy?: GovernancePolicy,
): Promise<GovernanceEvaluation> {
  const toolRiskLevel = tool.riskLevel ?? RiskLevel.LOW;
  const toolWeight = RISK_LEVEL_WEIGHTS[toolRiskLevel] ?? 0;

  // 1. Check if blocked by agent policy
  if (policy?.blockedRiskLevel) {
    const blockedWeight = RISK_LEVEL_WEIGHTS[policy.blockedRiskLevel] ?? 3;
    if (toolWeight >= blockedWeight) {
      return {
        requiresApproval: false,
        isBlocked: true,
        reason: `Tool '${tool.name}' has risk level '${toolRiskLevel}', which meets or exceeds blocked risk level threshold '${policy.blockedRiskLevel}'.`,
        riskLevel: toolRiskLevel,
      };
    }
  }

  let requiresApproval = false;
  let reason: string | undefined;

  // 2. Check if tool-level requiresApproval predicate is set and triggered
  if (typeof tool.requiresApproval === "function") {
    try {
      const predicateResult = await tool.requiresApproval(input, context);
      if (predicateResult) {
        requiresApproval = true;
        reason = `Tool '${tool.name}' dynamic approval predicate required human confirmation.`;
      }
    } catch (err) {
      requiresApproval = true;
      reason = `Tool '${tool.name}' approval predicate threw an error: ${err instanceof Error ? err.message : String(err)}. Requiring approval as safety fallback.`;
    }
  }

  // 3. Check if policy minApprovalRiskLevel is met or exceeded
  if (!requiresApproval && policy?.minApprovalRiskLevel) {
    const policyMinWeight = RISK_LEVEL_WEIGHTS[policy.minApprovalRiskLevel] ?? 0;
    if (toolWeight >= policyMinWeight) {
      requiresApproval = true;
      reason = `Tool '${tool.name}' has risk level '${toolRiskLevel}', which meets or exceeds governance threshold '${policy.minApprovalRiskLevel}'.`;
    }
  }

  return {
    requiresApproval,
    isBlocked: false,
    reason,
    riskLevel: toolRiskLevel,
  };
}
