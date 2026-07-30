export interface SecurityContext {
  userId?: string;
  tenantId?: string;
  roles?: string[];
  scopes?: string[];
  [key: string]: unknown;
}

export interface PIIRedactionRule {
  name: string;
  pattern: RegExp;
  replacement: string;
}

export interface GuardrailEvaluation {
  allowed: boolean;
  sanitizedInput?: string;
  redactedOutput?: string;
  violations?: string[];
  riskScore?: number;
}

export interface SecurityGuardrailConfig {
  enablePIIRedaction?: boolean;
  enablePromptInjectionProtection?: boolean;
  customInjectionPatterns?: RegExp[];
  customPIIRules?: PIIRedactionRule[];
  blockedKeywords?: string[];
}

export interface SandboxOptions {
  timeoutMs?: number;
  maxBufferBytes?: number;
  allowedEnvKeys?: string[];
  cwdBoundary?: string;
}

export interface SandboxResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}
