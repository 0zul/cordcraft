import pino, { type Logger as PinoBaseLogger, type LoggerOptions as PinoBaseOptions } from 'pino';
import pretty from 'pino-pretty';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface ILogger {
  level: LogLevel;
  debug(message: unknown, ...args: unknown[]): void;
  info(message: unknown, ...args: unknown[]): void;
  warn(message: unknown, ...args: unknown[]): void;
  error(message: unknown, ...args: unknown[]): void;
  fatal(message: unknown, ...args: unknown[]): void;
  child(bindings: string | Record<string, unknown>): ILogger;
}

export interface LoggerConfig {
  /** Logger provider: 'pino' (default with beautiful colors) or 'console' */
  provider?: 'pino' | 'console';
  /** Log level: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'. Default: 'info' */
  level?: LogLevel;
  /** Primary tag/name for logger. Default: 'Bot' */
  tag?: string;
  /** Whether to colorize output. Default: true */
  colorize?: boolean;
  /** Custom options passed directly to pino */
  pinoOptions?: PinoBaseOptions;
}

const colors = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bright: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  blue: '\x1b[34m',
};

const levelOrder: Record<LogLevel, number> = {
  trace: 0,
  debug: 1,
  info: 2,
  warn: 3,
  error: 4,
  fatal: 5,
};

export class ConsoleLogger implements ILogger {
  public level: LogLevel = 'info';
  private tag: string;

  constructor(tag = 'Bot', level: LogLevel = 'info') {
    this.tag = tag;
    this.level = level;
  }

  child(bindings: string | Record<string, unknown>): ILogger {
    const childTag =
      typeof bindings === 'string'
        ? `${this.tag}:${bindings}`
        : `${this.tag}:${bindings.tag ?? 'child'}`;
    return new ConsoleLogger(childTag, this.level);
  }

  private formatTimestamp(): string {
    const d = new Date();
    const timeStr = d.toTimeString().split(' ')[0] ?? '';
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${colors.dim}[${timeStr}.${ms}]${colors.reset}`;
  }

  private formatTag(): string {
    return `${colors.magenta}[${this.tag}]${colors.reset}`;
  }

  debug(message: unknown, ...args: unknown[]): void {
    if (levelOrder[this.level] <= levelOrder.debug) {
      console.log(
        `${this.formatTimestamp()} ${colors.cyan}[DEBUG]${colors.reset} ${this.formatTag()}`,
        message,
        ...args,
      );
    }
  }

  info(message: unknown, ...args: unknown[]): void {
    if (levelOrder[this.level] <= levelOrder.info) {
      console.log(
        `${this.formatTimestamp()} ${colors.green}[INFO]${colors.reset} ${this.formatTag()}`,
        message,
        ...args,
      );
    }
  }

  warn(message: unknown, ...args: unknown[]): void {
    if (levelOrder[this.level] <= levelOrder.warn) {
      console.warn(
        `${this.formatTimestamp()} ${colors.yellow}[WARN]${colors.reset} ${this.formatTag()}`,
        message,
        ...args,
      );
    }
  }

  error(message: unknown, ...args: unknown[]): void {
    if (levelOrder[this.level] <= levelOrder.error) {
      console.error(
        `${this.formatTimestamp()} ${colors.red}[ERROR]${colors.reset} ${this.formatTag()}`,
        message,
        ...args,
      );
    }
  }

  fatal(message: unknown, ...args: unknown[]): void {
    if (levelOrder[this.level] <= levelOrder.fatal) {
      console.error(
        `${this.formatTimestamp()} ${colors.bright}${colors.red}[FATAL]${colors.reset} ${this.formatTag()}`,
        message,
        ...args,
      );
    }
  }
}

export class PinoLogger implements ILogger {
  private pino: PinoBaseLogger;
  public level: LogLevel;

  constructor(pinoInstance: PinoBaseLogger, level: LogLevel = 'info') {
    this.pino = pinoInstance;
    this.level = level;
  }

  child(bindings: string | Record<string, unknown>): ILogger {
    const childBindings = typeof bindings === 'string' ? { tag: bindings } : bindings;
    return new PinoLogger(this.pino.child(childBindings), this.level);
  }

  private normalize(message: unknown, args: unknown[]): { msg: string; extra?: unknown } {
    if (typeof message === 'string') {
      if (args.length === 0) return { msg: message };
      if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null) {
        return { msg: message, extra: args[0] };
      }
      return { msg: [message, ...args.map(String)].join(' ') };
    }

    if (typeof message === 'object' && message !== null) {
      const rest = args.map(String).join(' ');
      return { msg: rest || '', extra: message };
    }

    return { msg: String(message) };
  }

  debug(message: unknown, ...args: unknown[]): void {
    const { msg, extra } = this.normalize(message, args);
    if (extra) {
      this.pino.debug(extra, msg);
    } else {
      this.pino.debug(msg);
    }
  }

  info(message: unknown, ...args: unknown[]): void {
    const { msg, extra } = this.normalize(message, args);
    if (extra) {
      this.pino.info(extra, msg);
    } else {
      this.pino.info(msg);
    }
  }

  warn(message: unknown, ...args: unknown[]): void {
    const { msg, extra } = this.normalize(message, args);
    if (extra) {
      this.pino.warn(extra, msg);
    } else {
      this.pino.warn(msg);
    }
  }

  error(message: unknown, ...args: unknown[]): void {
    const { msg, extra } = this.normalize(message, args);
    if (extra) {
      this.pino.error(extra, msg);
    } else {
      this.pino.error(msg);
    }
  }

  fatal(message: unknown, ...args: unknown[]): void {
    const { msg, extra } = this.normalize(message, args);
    if (extra) {
      this.pino.fatal(extra, msg);
    } else {
      this.pino.fatal(msg);
    }
  }

  /** Direct access to underlying Pino instance */
  get rawPino(): PinoBaseLogger {
    return this.pino;
  }
}

/**
 * Creates a beautiful, colorized Pino Logger with pino-pretty.
 */
export function createPinoLogger(config: LoggerConfig = {}): PinoLogger {
  const level = config.level ?? 'info';
  const tag = config.tag ?? 'Bot';
  const colorize = config.colorize ?? true;

  const prettyStream = pretty({
    colorize,
    translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
    ignore: 'pid,hostname',
    messageFormat: '{if tag}\x1b[35m[{tag}]\x1b[0m {end}{msg}',
  });

  const basePino = pino(
    {
      level,
      ...config.pinoOptions,
    },
    prettyStream,
  );

  const taggedPino = tag ? basePino.child({ tag }) : basePino;
  return new PinoLogger(taggedPino, level);
}

/**
 * Factory to create either a Pino Logger with pino-pretty or a Console Logger.
 */
export function createLogger(config: LoggerConfig = {}): ILogger {
  const provider = config.provider ?? 'pino';

  if (provider === 'console') {
    return new ConsoleLogger(config.tag ?? 'Bot', config.level ?? 'info');
  }

  return createPinoLogger(config);
}

// Default export alias for Logger
export { createLogger as Logger };
