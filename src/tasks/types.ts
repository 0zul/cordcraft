export type TaskType = 'cron' | 'interval' | 'timeout';
export type TaskStatus = 'running' | 'paused' | 'stopped';

export type TaskHandler = () => Promise<void> | void;

export interface ScheduledTask {
  readonly id: string;
  readonly name?: string;
  readonly type: TaskType;
  readonly pattern?: string;
  readonly intervalMs?: number;
  lastRun?: Date;
  nextRun?: Date;
  status: TaskStatus;
  runCount: number;
  lastError?: Error;
}

export interface TaskOptions {
  name?: string;
  /** Whether to run immediately upon scheduling in addition to schedule (default: false) */
  runImmediately?: boolean;
}
