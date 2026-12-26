export const WRITE_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000] as const;

const WRITE_RATE_ERROR = /TooManyWrites|too many writes per second/i;

export async function retryWrite<Result>(write: () => Promise<Result>): Promise<Result> {
  for (const delayMs of WRITE_RETRY_DELAYS_MS) {
    try {
      return await write();
    } catch (error) {
      if (!(error instanceof Error) || !WRITE_RATE_ERROR.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return await write();
}
