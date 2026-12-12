import type { BotClient } from './BotClient.js';

export type ErrorSource =
  | 'slash'
  | 'prefix'
  | 'userContext'
  | 'messageContext'
  | 'autocomplete'
  | 'button'
  | 'selectMenu'
  | 'modal'
  | 'event'
  | 'guard'
  | 'task'
  | 'webhook'
  | 'unknown';

export interface ErrorEventContext {
  /** The thrown error or rejection value */
  error: unknown;
  /** Subsystem where the error originated */
  source: ErrorSource;
  /** Command name, event name, component customId, or task ID (if available) */
  name?: string;
  /** Active interaction / message context (if available) */
  ctx?: any;
  /** The BotClient instance */
  client: BotClient;
}

/**
 * Global error handler callback.
 * Return `true` if you already replied/handled the error to suppress CordCraft's default error embed.
 */
export type GlobalErrorHandler = (
  info: ErrorEventContext,
) => Promise<boolean | void> | boolean | void;

export class ErrorBoundary {
  private handlers = new Set<GlobalErrorHandler>();

  addHandler(handler: GlobalErrorHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  clear(): void {
    this.handlers.clear();
  }

  get size(): number {
    return this.handlers.size;
  }

  /**
   * Dispatch an error through all registered global error handlers.
   * Returns `true` if any handler explicitly handled it (returned `true`).
   */
  async dispatch(info: ErrorEventContext): Promise<boolean> {
    let handled = false;
    for (const handler of this.handlers) {
      try {
        const res = await handler(info);
        if (res === true) {
          handled = true;
        }
      } catch (handlerErr) {
        info.client.logger.error('Error inside global onError handler:', handlerErr);
      }
    }
    return handled;
  }
}
