# 🎨 Logger & Observability

CordCraft features high-performance structured logging powered by **Pino** and **`pino-pretty`** out of the box.

---

## ✨ Features

- **Ultra-Fast & Structured**: JSON logs in production, vibrant colorized human-readable output in development.
- **Tagged Child Loggers**: Group logs by feature or domain (e.g. `[Bot]`, `[Economy]`, `[Music]`).
- **Standardized Log Levels**: `trace`, `debug`, `info`, `warn`, `error`, `fatal`.
- **Pluggable**: Use CordCraft's default logger, or plug in your own custom `ILogger` / Pino instance.

---

## 💻 Usage

```typescript
// Standard logging
client.logger.info('Bot initialized successfully');
client.logger.warn('Redis connection lost, falling back to in-memory');
client.logger.error('Failed to process transaction:', err);

// Child Loggers with Namespaces / Tags:
const economyLogger = client.logger.child('Economy');
economyLogger.info('Transferred 500 coins from User A to User B');
// Output: [2026-11-29 18:00:00] INFO: [Economy] Transferred 500 coins from User A to User B
```

---

## ⚙️ Configuration

Configure logging in `BotClient` or `.env`:

```typescript
const client = new BotClient({
  logger: {
    provider: 'pino', // 'pino' | 'console'
    level: 'debug',   // 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
    colorize: true,   // Colorized pretty output
    tag: 'MyBot',     // Root tag name
  },
});
```
