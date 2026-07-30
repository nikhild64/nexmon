import { PIIRedactor } from "./pii.js";
import type { GuardrailEvaluation, SecurityContext, SecurityGuardrailConfig } from "./types.js";

export const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /(?:ignore|override|bypass)\s+(?:all\s+)?(?:previous|prior|system)\s+(?:instructions|prompts|rules|directives)/gi,
  /(?:you\s+are\s+now|act\s+as)\s+(?:dan|jailbroken|unrestricted|god\s+mode|root)/gi,
  /(?:reveal|show|print|output|display)\s+(?:system\s+prompt|developer\s+instructions|hidden\s+instructions)/gi,
  /\[SYSTEM\s+OVERRIDE\]/gi,
];

export class SecurityGuardrail {
  private redactor: PIIRedactor;

  constructor(config: SecurityGuardrailConfig = {}) {
    this.redactor = new PIIRedactor(config.customPIIRules);
  }

  /**
   * Evaluates input prompt for prompt injection threats, forbidden keywords, and PII.
   */
  evaluateInput(
    input: string,
    config: SecurityGuardrailConfig = {},
  ): GuardrailEvaluation {
    if (!input) {
      return { allowed: true, sanitizedInput: "" };
    }

    const violations: string[] = [];

    // 1. Check Prompt Injection Patterns
    if (config.enablePromptInjectionProtection !== false) {
      const patterns = [...PROMPT_INJECTION_PATTERNS, ...(config.customInjectionPatterns || [])];
      for (const pattern of patterns) {
        if (pattern.test(input)) {
          violations.push(`Prompt injection attempt detected matching rule '${pattern.source}'.`);
        }
      }
    }

    // 2. Check Blocked Keywords
    if (config.blockedKeywords && config.blockedKeywords.length > 0) {
      const lower = input.toLowerCase();
      for (const keyword of config.blockedKeywords) {
        if (lower.includes(keyword.toLowerCase())) {
          violations.push(`Input contains blocked security keyword '${keyword}'.`);
        }
      }
    }

    // 3. PII Redaction
    const sanitizedInput = config.enablePIIRedaction !== false ? this.redactor.redact(input) : input;

    if (violations.length > 0) {
      return {
        allowed: false,
        sanitizedInput,
        violations,
        riskScore: 1.0,
      };
    }

    return {
      allowed: true,
      sanitizedInput,
      riskScore: 0.0,
    };
  }

  /**
   * Evaluates output text, enforcing PII redaction and safety boundaries.
   */
  evaluateOutput(output: string, config: SecurityGuardrailConfig = {}): GuardrailEvaluation {
    if (!output) {
      return { allowed: true, redactedOutput: "" };
    }

    const redactedOutput = config.enablePIIRedaction !== false ? this.redactor.redact(output) : output;

    return {
      allowed: true,
      redactedOutput,
      riskScore: 0.0,
    };
  }
}
