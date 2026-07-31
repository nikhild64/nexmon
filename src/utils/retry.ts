export async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 0,
  timeoutMs?: number,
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
      // Exponential backoff: 2^attempt * 1000ms, max 10s
      const delay = Math.min(Math.pow(2, attempt) * 1000, 10000);
      await new Promise((res) => setTimeout(res, delay));
    }
  }
}
