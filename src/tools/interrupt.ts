import type { RiskLevel } from "./governance.js";
import type { ToolContext } from "./types.js";

export interface ApprovalRequest {
  id: string;
  toolName: string;
  riskLevel: RiskLevel;
  input: unknown;
  context?: ToolContext;
  reason?: string;
  timestamp: number;
}

export interface ApprovalDecision {
  approved: boolean;
  reason?: string;
  humanFeedback?: string;
}

export type ApprovalHandler = (
  request: ApprovalRequest,
) => Promise<ApprovalDecision> | ApprovalDecision;
