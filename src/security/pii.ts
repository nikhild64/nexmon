import type { PIIRedactionRule } from "./types.js";

export const DEFAULT_PII_RULES: PIIRedactionRule[] = [
  {
    name: "API_SECRET_KEY",
    pattern:
      /(?:sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{36}|Bearer\s+[a-zA-Z0-9._-]{20,}|NEXMON_API_KEY\s*=\s*['"]?[a-zA-Z0-9._-]{10,}['"]?)/gi,
    replacement: "[REDACTED_API_KEY]",
  },
  {
    name: "CREDIT_CARD",
    pattern:
      /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|6(?:011|5[0-9]{2})[0-9]{12})\b/g,
    replacement: "[REDACTED_CREDIT_CARD]",
  },
  {
    name: "SSN",
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: "[REDACTED_SSN]",
  },
  {
    name: "EMAIL",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "[REDACTED_EMAIL]",
  },
];

export class PIIRedactor {
  private rules: PIIRedactionRule[];

  constructor(customRules: PIIRedactionRule[] = []) {
    this.rules = [...DEFAULT_PII_RULES, ...customRules];
  }

  /**
   * Redacts sensitive secrets and PII from a string.
   */
  redact(text: string): string {
    if (!text || typeof text !== "string") return text;
    let sanitized = text;
    for (const rule of this.rules) {
      sanitized = sanitized.replace(rule.pattern, rule.replacement);
    }
    return sanitized;
  }

  /**
   * Recursively redacts PII from an object or data payload.
   */
  redactObject<T>(data: T): T {
    if (data === null || data === undefined) return data;

    if (typeof data === "string") {
      return this.redact(data) as unknown as T;
    }

    if (Array.isArray(data)) {
      return data.map((item) => this.redactObject(item)) as unknown as T;
    }

    if (typeof data === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
        result[key] = this.redactObject(value);
      }
      return result as T;
    }

    return data;
  }
}
