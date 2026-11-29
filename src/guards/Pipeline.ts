import type { Guard, GuardFn, MiddlewareExecutionResult, NextFunction } from './types.js';

export class MiddlewarePipeline {
  private globalGuards: Guard[] = [];

  /**
   * Register one or more global guards/middlewares.
   * Global guards run on every interaction before command-level or component-level guards.
   */
  use(...guards: Guard[]): this {
    this.globalGuards.push(...guards);
    return this;
  }

  /**
   * Get all registered global guards.
   */
  getGlobalGuards(): Guard[] {
    return [...this.globalGuards];
  }

  /**
   * Clear all registered global guards.
   */
  clear(): void {
    this.globalGuards = [];
  }

  /**
   * Execute the full pipeline: global guards followed by any contextual guards.
   *
   * @param ctx The interaction context (CommandContext, UserCommandContext, etc.)
   * @param contextualGuards Additional guards specified on the command/component/subcommand
   * @returns true if the entire pipeline permitted execution, false if short-circuited
   */
  async execute<TContext = any>(
    ctx: TContext,
    contextualGuards: Guard<TContext>[] = [],
  ): Promise<MiddlewareExecutionResult> {
    const allGuards: Guard<TContext>[] = [...this.globalGuards, ...contextualGuards];

    if (allGuards.length === 0) {
      return { allowed: true };
    }

    let prevIndex = -1;

    try {
      const dispatch = async (index: number): Promise<boolean> => {
        if (index <= prevIndex) {
          throw new Error('next() called multiple times within a guard/middleware');
        }
        prevIndex = index;

        if (index === allGuards.length) {
          return true;
        }

        const currentGuard = allGuards[index]!;
        const fn: GuardFn<TContext> =
          typeof currentGuard === 'function' ? currentGuard : currentGuard.run;

        let nextCalled = false;
        const next: NextFunction = async () => {
          nextCalled = true;
          const allowed = await dispatch(index + 1);
          if (!allowed) {
            return;
          }
        };

        // If the function takes only 1 parameter (or 0), treat it as a predicate guard
        if (fn.length <= 1) {
          const result = await fn(ctx, next);
          if (result === false) {
            return false;
          }
          return await dispatch(index + 1);
        } else {
          // It's a standard middleware expecting (ctx, next)
          const result = await fn(ctx, next);
          if (result === false) {
            return false;
          }
          // If next() was called, its result determines continuation.
          // If next() was not called and it didn't return false, it intentionally halted the chain.
          return nextCalled;
        }
      };

      const allowed = await dispatch(0);
      return { allowed };
    } catch (err: any) {
      return {
        allowed: false,
        error: err instanceof Error ? err : new Error(String(err)),
      };
    }
  }
}
