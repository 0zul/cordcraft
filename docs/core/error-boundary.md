# 🛡️ Global Error Boundary (`client.onError`)

Intercept unhandled errors across slash commands, prefix commands, buttons, select menus, modals, and event listeners in a single place — ideal for sending alerts to Sentry/Discord log channels or turning domain errors into friendly user replies.

```typescript
class InsufficientCoinsError extends Error {}

const unsubscribe = client.onError(async ({ error, source, name, ctx }) => {
  if (error instanceof InsufficientCoinsError && ctx) {
    await ctx.replyWarning('Not Enough Coins', error.message, true);
    return true; // Suppresses CordCraft's default generic error embed
  }

  // Report unexpected errors to Sentry / Discord webhook
  client.logger.error(`[ErrorBoundary:${source}:${name}]`, error);
});
```

- **Sources**: `'slash' | 'prefix' | 'userContext' | 'messageContext' | 'autocomplete' | 'button' | 'selectMenu' | 'modal' | 'event' | 'guard' | 'task' | 'webhook' | 'unknown'`.
- Return `true` when your handler already replied to suppress CordCraft's fallback error message.
- Call `unsubscribe()` at any time to detach the handler.
