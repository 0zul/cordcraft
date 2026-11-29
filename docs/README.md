# 📚 CordCraft Documentation

Welcome to the official documentation for **CordCraft** — an extensive, developer-friendly, fully-typed Discord Bot Framework for TypeScript with out-of-the-box multi-database support, audio engine, hot-reloading, and an extensible guard pipeline.

---

## 🗺️ Documentation Directory

### 🚀 Getting Started
- [Getting Started](./getting-started.md) — Installation, requirements, configuration, and building your first bot in 5 minutes.

### 🧠 Core Architecture
- [BotClient Architecture](./core/bot-client.md) — Client lifecycle, options, graceful shutdown, and signal handling.
- [Interaction Contexts](./core/context.md) — `CommandContext`, `UserCommandContext`, `MessageCommandContext`, response helpers, and preset embeds.
- [Logger & Observability](./core/logger.md) — Pino integration, pretty colorized output, tags, and structured JSON logs.

### ⚡ Commands & Routing
- [Slash Commands](./commands/slash-commands.md) — Authoring commands with `defineCommand`, typed options, autocompletion, and guards.
- [Subcommands & CommandBuilder](./commands/subcommands.md) — Declarative subcommands, groups, and fluent chainable `CommandBuilder`.
- [Context Menu Commands](./commands/context-menus.md) — Right-click User & Message context commands (`defineUserCommand`, `defineMessageCommand`).
- [Smart Deployment & Sync](./commands/deployment.md) — Zero-redundant REST API diffing, duplicate command policies, and deployment scopes.

### 🗄️ Multi-Database Layer
- [Database Overview](./database/overview.md) — Switching between SQLite, PostgreSQL, MySQL, and MongoDB with zero code changes.
- [Type-Safe Repositories](./database/repository.md) — Typed CRUD operations, advanced query operators (`$gte`, `$in`, `$like`), and pagination.
- [Key-Value Store](./database/key-value-store.md) — Namespace stores for guild settings, user caches, and TTL expiration.

### 🛡️ Guards & Middleware Pipeline
- [Guards & Middleware](./guards-and-middleware/guards.md) — Global middlewares (`client.use`), custom guards (`defineGuard`), and the catalog of **16 built-in guards** with dynamic database resolvers.

### 📂 File-System Module Loader
- [Module Loader & Hot-Reloading](./loader/module-loader.md) — Recursive autoloading for commands, events, components, and zero-restart hot-reloading in dev.

### 🎵 Audio & Voice Engine
- [Music Engine & Nodes](./music/music-engine.md) — Lavalink & NodeLink integration, voice packet routing, queue management, and audio filters.

### 🧩 Interactive Components & UI
- [Components & Paginator](./components/interactive-components.md) — Buttons, select menus, modals, parameterized routing (`{roleId}`), and one-line embed pagination.

### ⚡ Caching & Key-Value Store
- [Caching & Redis Layer](./cache/caching-and-redis.md) — In-memory & optional Redis cache, cache-aside pattern (`wrap`), TTL expiration, and isolated key-value stores.

### ⏰ Background Tasks & Cron Scheduler
- [Task Scheduler](./tasks/task-scheduler.md) — Cron jobs (`scheduleCron`), human-readable interval loops (`scheduleInterval`), delayed timeouts, pause/resume/cancel controls, and error isolation.

### 🌐 Internationalization (i18n)
- [Internationalization](./i18n/internationalization.md) — Multi-language support, automatic Discord interaction locale resolution, dictionary file loading, and `ctx.t(...)` interpolation.

### 🩺 Health Checks & Diagnostics
- [Health Diagnostics & HTTP Probes](./health/health-checks.md) — Gateway status, DB latency, process memory stats, and zero-dependency HTTP server (`/health`, `/live`, `/ready`) for Kubernetes/Docker.
