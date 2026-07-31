export interface RetryOptions {
  maxRetries?: number;
  timeoutMs?: number;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 0,
  timeoutMs?: number,
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      if (timeoutMs && timeoutMs > 0) {
        let timer: NodeJS.Timeout | undefined;
        try {
          const timeoutPromise = new Promise<T>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Operation timed out after ${timeoutMs}ms`)),
              timeoutMs,
            );
          });
          return await Promise.race([operation(), timeoutPromise]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
      return await operation();
    } catch (error) {
      if (attempt >= maxRetries) {
        throw error;
      }
      attempt++;
      const errStr = String(error).toLowerCase();
      const isRateLimit =
        errStr.includes("429") || errStr.includes("rate limit") || errStr.includes("503");

      const maxBackoff = isRateLimit ? 30000 : 10000;
      const baseDelay = Math.min(2 ** attempt * 1000, maxBackoff);
      // Full Jitter: random between 0 and baseDelay
      const delay = Math.floor(Math.random() * baseDelay);

      if (onRetry) {
        onRetry(attempt, delay, error);
      }
      await new Promise((res) => setTimeout(res, delay));
    }
  }
}
