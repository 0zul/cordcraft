export type QueueTaskExecutor<T, R> = (item: T, index: number) => Promise<R>;

export interface QueueOptions {
  /**
   * Maximum concurrent tasks executing at the same time. Defaults to 1.
   */
  concurrency?: number;

  /**
   * Minimum delay (in milliseconds) between starting task executions to prevent rate limit bursts. Defaults to 50ms.
   */
  delayBetweenTasksMs?: number;

  /**
   * Maximum number of retry attempts for failed tasks. Defaults to 3.
   */
  maxRetries?: number;

  /**
   * Initial backoff delay (in milliseconds) before retrying a failed task. Defaults to 500ms.
   */
  initialRetryDelayMs?: number;
}

export interface QueueProgress<T, R> {
  completed: number;
  total: number;
  item: T;
  result?: R;
  percentage: number;
}

export interface QueueTaskError<T> {
  item: T;
  error: Error;
  attempts: number;
}
