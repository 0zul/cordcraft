export type NextFunction = () => Promise<void>;

/**
 * A guard function can be:
 * 1. A middleware: `(ctx, next) => { ... await next(); }`
 * 2. A predicate: `(ctx) => boolean | Promise<boolean>`
 *    - Returning `false` short-circuits the pipeline.
 *    - Returning `true` or `undefined` allows continuation.
 *    - Throwing an error halts the pipeline and logs/replies with an error.
 */
export type GuardFn<TContext = any> = (
  ctx: TContext,
  next: NextFunction,
) => Promise<boolean | void> | boolean | void;

export interface GuardObject<TContext = any> {
  name?: string;
  run: GuardFn<TContext>;
}

export type Guard<TContext = any> = GuardFn<TContext> | GuardObject<TContext>;

export interface MiddlewareExecutionResult {
  allowed: boolean;
  error?: Error;
}
