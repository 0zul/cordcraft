import { EventEmitter } from 'node:events';
import type { QueueOptions, QueueProgress, QueueTaskError, QueueTaskExecutor } from './types.js';

interface InternalQueueItem<T, R> {
  id: string;
  item: T;
  index: number;
  executor: QueueTaskExecutor<T, R>;
  resolve: (value: R) => void;
  reject: (reason: any) => void;
  attempts: number;
}

export class MassActionQueue<T = any, R = any> extends EventEmitter {
  private queue: InternalQueueItem<T, R>[] = [];
  private activeCount = 0;
  private isPaused = false;
  private totalEnqueued = 0;
  private completedCount = 0;
  private results: R[] = [];
  private concurrency: number;
  private delayBetweenTasksMs: number;
  private maxRetries: number;
  private initialRetryDelayMs: number;
  private drainResolvers: Array<() => void> = [];

  constructor(options: QueueOptions = {}) {
    super();
    this.concurrency = Math.max(1, options.concurrency ?? 1);
    this.delayBetweenTasksMs = Math.max(0, options.delayBetweenTasksMs ?? 50);
    this.maxRetries = Math.max(0, options.maxRetries ?? 3);
    this.initialRetryDelayMs = Math.max(100, options.initialRetryDelayMs ?? 500);
  }

  get size(): number {
    return this.queue.length;
  }

  get running(): number {
    return this.activeCount;
  }

  get completed(): number {
    return this.completedCount;
  }

  get total(): number {
    return this.totalEnqueued;
  }

  get paused(): boolean {
    return this.isPaused;
  }

  add(item: T, executor: QueueTaskExecutor<T, R>): Promise<R> {
    const index = this.totalEnqueued++;
    return new Promise<R>((resolve, reject) => {
      this.queue.push({
        id: `q_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        item,
        index,
        executor,
        resolve,
        reject,
        attempts: 0,
      });
      this.processNext();
    });
  }

  addAll(items: T[], executor: QueueTaskExecutor<T, R>): Promise<R[]> {
    const promises = items.map((item) => this.add(item, executor));
    return Promise.all(promises);
  }

  pause(): void {
    this.isPaused = true;
    this.emit('paused');
  }

  resume(): void {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.emit('resumed');
    this.processNext();
  }

  clear(): void {
    const dropped = this.queue.splice(0, this.queue.length);
    for (const task of dropped) {
      task.reject(new Error('Queue cleared before task execution'));
    }
  }

  /**
   * Wait until all enqueued tasks have finished executing.
   */
  async drain(): Promise<R[]> {
    if (this.queue.length === 0 && this.activeCount === 0) {
      return [...this.results];
    }
    await new Promise<void>((resolve) => {
      this.drainResolvers.push(resolve);
    });
    return [...this.results];
  }

  private processNext(): void {
    if (this.isPaused) return;

    while (this.activeCount < this.concurrency && this.queue.length > 0) {
      const task = this.queue.shift();
      if (!task) break;

      this.activeCount++;
      this.executeTask(task);
    }
  }

  private async executeTask(task: InternalQueueItem<T, R>): Promise<void> {
    task.attempts++;

    let shouldRetry = false;
    try {
      const result = await task.executor(task.item, task.index);
      this.completedCount++;
      this.results.push(result);
      task.resolve(result);

      const progress: QueueProgress<T, R> = {
        completed: this.completedCount,
        total: this.totalEnqueued,
        item: task.item,
        result,
        percentage: Math.round((this.completedCount / this.totalEnqueued) * 100),
      };
      this.emit('progress', progress);
    } catch (err: any) {
      if (task.attempts <= this.maxRetries) {
        shouldRetry = true;
        let retryDelay = this.initialRetryDelayMs * Math.pow(2, task.attempts - 1);
        if (err?.retryAfter) {
          retryDelay = Math.max(retryDelay, Number(err.retryAfter) * 1000);
        }

        setTimeout(() => {
          this.queue.unshift(task);
          this.activeCount--;
          this.processNext();
        }, retryDelay);
        return;
      }

      const taskError: QueueTaskError<T> = {
        item: task.item,
        error: err instanceof Error ? err : new Error(String(err)),
        attempts: task.attempts,
      };
      this.emit('error', taskError);
      task.reject(taskError.error);
    } finally {
      if (!shouldRetry) {
        this.activeCount--;
      }
    }

    if (this.queue.length === 0 && this.activeCount === 0) {
      this.emit('drain', [...this.results]);
      for (const resolver of this.drainResolvers) {
        resolver();
      }
      this.drainResolvers = [];
    }

    // Schedule spacing delay before processing next item on this worker slot
    if (this.delayBetweenTasksMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayBetweenTasksMs));
    }

    this.processNext();
  }
}
