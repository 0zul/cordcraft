import type { BotClient } from '../core/BotClient.js';
import { getNextCronDate, matchesCron, parseDuration } from './cronUtils.js';
import type { ScheduledTask, TaskHandler, TaskOptions } from './types.js';

interface InternalTask extends ScheduledTask {
  handler: TaskHandler;
  timer?: NodeJS.Timeout;
}

export class TaskScheduler {
  private tasks: Map<string, InternalTask> = new Map();
  private cronTicker?: NodeJS.Timeout;

  constructor(private readonly client?: BotClient) {
    this.startCronTicker();
  }

  private startCronTicker(): void {
    // Check every second for cron executions
    let lastCheckedMinute = -1;

    this.cronTicker = setInterval(async () => {
      const now = new Date();
      const currentMinute = now.getMinutes();

      // Only evaluate cron tasks once per minute
      if (currentMinute === lastCheckedMinute) return;
      lastCheckedMinute = currentMinute;

      for (const task of this.tasks.values()) {
        if (task.type === 'cron' && task.status === 'running' && task.pattern) {
          try {
            if (matchesCron(task.pattern, now)) {
              await this.executeTask(task);
              task.nextRun = getNextCronDate(task.pattern, now);
            }
          } catch (err: any) {
            this.logError(`Error evaluating cron for task "${task.id}":`, err);
          }
        }
      }
    }, 1000);

    // Prevent blocking process exit
    if (this.cronTicker && typeof this.cronTicker.unref === 'function') {
      this.cronTicker.unref();
    }
  }

  /**
   * Schedule a recurring task using a standard 5-field cron pattern.
   *
   * @param id Unique task identifier
   * @param cronPattern 5-field cron syntax (e.g. '0 0 * * *' for daily at midnight)
   * @param handler Async function to execute
   * @param options Task metadata and options
   */
  schedule(
    id: string,
    cronPattern: string,
    handler: TaskHandler,
    options?: TaskOptions,
  ): this {
    if (this.tasks.has(id)) {
      this.cancel(id);
    }

    const nextRun = getNextCronDate(cronPattern);

    const task: InternalTask = {
      id,
      name: options?.name,
      type: 'cron',
      pattern: cronPattern,
      status: 'running',
      runCount: 0,
      nextRun,
      handler,
    };

    this.tasks.set(id, task);

    if (options?.runImmediately) {
      void this.executeTask(task);
    }

    return this;
  }

  /**
   * Schedule a recurring task to execute at a fixed time interval.
   *
   * @param id Unique task identifier
   * @param interval Milliseconds or duration string (e.g. '30s', '5m', '1h')
   * @param handler Async function to execute
   * @param options Task metadata and options
   */
  interval(
    id: string,
    interval: number | string,
    handler: TaskHandler,
    options?: TaskOptions,
  ): this {
    if (this.tasks.has(id)) {
      this.cancel(id);
    }

    const intervalMs = parseDuration(interval);
    const nextRun = new Date(Date.now() + intervalMs);

    const task: InternalTask = {
      id,
      name: options?.name,
      type: 'interval',
      intervalMs,
      status: 'running',
      runCount: 0,
      nextRun,
      handler,
    };

    const timer = setInterval(async () => {
      if (task.status === 'running') {
        task.nextRun = new Date(Date.now() + intervalMs);
        await this.executeTask(task);
      }
    }, intervalMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    task.timer = timer;
    this.tasks.set(id, task);

    if (options?.runImmediately) {
      void this.executeTask(task);
    }

    return this;
  }

  /**
   * Schedule a one-off delayed task.
   *
   * @param id Unique task identifier
   * @param delay Milliseconds or duration string (e.g. '10s', '1h')
   * @param handler Async function to execute
   */
  after(
    id: string,
    delay: number | string,
    handler: TaskHandler,
    name?: string,
  ): this {
    if (this.tasks.has(id)) {
      this.cancel(id);
    }

    const delayMs = parseDuration(delay);
    const nextRun = new Date(Date.now() + delayMs);

    const task: InternalTask = {
      id,
      name,
      type: 'timeout',
      intervalMs: delayMs,
      status: 'running',
      runCount: 0,
      nextRun,
      handler,
    };

    const timer = setTimeout(async () => {
      if (task.status === 'running') {
        await this.executeTask(task);
        task.status = 'stopped';
        task.nextRun = undefined;
      }
    }, delayMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    task.timer = timer;
    this.tasks.set(id, task);

    return this;
  }

  /**
   * Manually trigger immediate execution of a scheduled task.
   */
  async runNow(id: string): Promise<void> {
    const task = this.tasks.get(id);
    if (!task) {
      throw new Error(`Task with id "${id}" not found.`);
    }

    await this.executeTask(task);
  }

  /**
   * Pause execution of an active task without deleting it.
   */
  pause(id: string): boolean {
    const task = this.tasks.get(id);
    if (task && task.status === 'running') {
      task.status = 'paused';
      return true;
    }
    return false;
  }

  /**
   * Resume a paused task.
   */
  resume(id: string): boolean {
    const task = this.tasks.get(id);
    if (task && task.status === 'paused') {
      task.status = 'running';
      return true;
    }
    return false;
  }

  /**
   * Cancel and remove a scheduled task.
   */
  cancel(id: string): boolean {
    const task = this.tasks.get(id);
    if (!task) return false;

    if (task.timer) {
      clearInterval(task.timer);
      clearTimeout(task.timer);
    }

    task.status = 'stopped';
    return this.tasks.delete(id);
  }

  /**
   * Stop all active tasks and cancel timers.
   */
  stopAll(): void {
    if (this.cronTicker) {
      clearInterval(this.cronTicker);
      this.cronTicker = undefined;
    }

    for (const task of this.tasks.values()) {
      if (task.timer) {
        clearInterval(task.timer);
        clearTimeout(task.timer);
      }
      task.status = 'stopped';
    }

    this.tasks.clear();
  }

  /**
   * Get public task details by ID.
   */
  get(id: string): ScheduledTask | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;

    return {
      id: task.id,
      name: task.name,
      type: task.type,
      pattern: task.pattern,
      intervalMs: task.intervalMs,
      lastRun: task.lastRun,
      nextRun: task.nextRun,
      status: task.status,
      runCount: task.runCount,
      lastError: task.lastError,
    };
  }

  /**
   * List all registered tasks.
   */
  list(): ScheduledTask[] {
    return Array.from(this.tasks.values()).map((task) => ({
      id: task.id,
      name: task.name,
      type: task.type,
      pattern: task.pattern,
      intervalMs: task.intervalMs,
      lastRun: task.lastRun,
      nextRun: task.nextRun,
      status: task.status,
      runCount: task.runCount,
      lastError: task.lastError,
    }));
  }

  private async executeTask(task: InternalTask): Promise<void> {
    try {
      task.lastRun = new Date();
      task.runCount++;
      await task.handler();
    } catch (err: any) {
      task.lastError = err instanceof Error ? err : new Error(String(err));
      this.logError(`Unhandled error in background task "${task.id}":`, err);
    }
  }

  private logError(message: string, error: any): void {
    if (this.client?.logger) {
      this.client.logger.error(`[Tasks] ${message}`, error);
    } else {
      console.error(`[Tasks] ${message}`, error);
    }
  }
}
