# 📚 CordCraft Documentation

Welcome to the official documentation for **CordCraft** — an extensive, developer-friendly, fully-typed Discord Bot Framework for TypeScript with out-of-the-box multi-database support, audio engine, hot-reloading, and an extensible guard pipeline.

---

## 🗺️ Documentation Directory

### 🚀 Getting Started
- [Getting Started](./getting-started.md) — Installation, requirements, configuration, and building your first bot in 5 minutes.
- [Interactive CLI (`cordcraft`)](./cli/cli.md) — Scaffold bots (`init`), generate modules (`g`), run diagnostics (`doctor`), and deploy slash commands (`deploy`).

### 🧠 Core Architecture
- [BotClient Architecture](./core/bot-client.md) — Client lifecycle, options, graceful shutdown, and signal handling.
- [Interaction Contexts](./core/context.md) — `CommandContext`, `UserCommandContext`, `MessageCommandContext`, response helpers, and preset embeds.
- [Logger & Observability](./core/logger.md) — Pino integration, pretty colorized output, tags, and structured JSON logs.
- [Global Error Boundary](./core/error-boundary.md) — Intercept unhandled command, component, and event errors with `client.onError(...)`.
- [PresenceManager](./core/presence.md) — Typed `client.presenceManager` activity helpers (`playing`, `watching`, `custom` + emoji), interval status rotation with `{guilds}`/`{users}` templates, and reconnect/restart persistence.

### ⚡ Commands & Routing
- [Slash Commands](./commands/slash-commands.md) — Authoring commands with `defineCommand`, typed options, autocompletion, and guards.
- [Prefix Commands](./commands/prefix-commands.md) — Message commands (`definePrefixCommand`), aliases, quoted arguments, mention prefix, and dynamic per-guild DB prefixes.
- [Subcommands & CommandBuilder](./commands/subcommands.md) — Declarative subcommands, groups, and fluent chainable `CommandBuilder`.
- [Context Menu Commands](./commands/context-menus.md) — Right-click User & Message context commands (`defineUserCommand`, `defineMessageCommand`).
- [Smart Deployment & Sync](./commands/deployment.md) — Zero-redundant REST API diffing, per-command guild scoping (`guildIds`, `devOnly`, `scope`), and duplicate command policies.

### 🗄️ Multi-Database Layer
- [Database Overview](./database/overview.md) — Switching between SQLite, PostgreSQL, MySQL, and MongoDB with zero code changes.
- [Multi-Database Allocation & Routing](./database/multi-database-routing.md) — Connect multiple databases simultaneously (e.g., Postgres + MongoDB) and allocate repositories & KV namespaces declaratively.
- [Type-Safe Repositories](./database/repository.md) — Typed CRUD operations, advanced query operators (`$gte`, `$in`, `$like`), and pagination.
- [Key-Value Store](./database/key-value-store.md) — Namespace stores for guild settings, user caches, and TTL expiration.
- [Database Migrations](./database/migrations.md) — Lightweight versioned `up()`/`down()` migration runner across all drivers and Multi-DB connections.

### 🛡️ Guards & Middleware Pipeline
- [Guards & Middleware](./guards-and-middleware/guards.md) — Global middlewares (`client.use`), custom guards (`defineGuard`), and the catalog of **22 built-in guards** with dynamic database resolvers.

### 📂 File-System Module Loader
- [Module Loader & Hot-Reloading](./loader/module-loader.md) — Recursive autoloading for commands, events, components, and zero-restart hot-reloading in dev.

### 🎵 Audio & Voice Engine
- [Music Engine & Nodes](./music/music-engine.md) — Lavalink & NodeLink integration, voice packet routing, queue management, and audio filters.

### 🧩 Interactive Components & UI
- [Components & Paginator](./components/interactive-components.md) — Buttons, select menus, modals, parameterized routing (`{roleId}`), and one-line embed pagination.

### ⚡ Caching & Key-Value Store
- [Caching & Redis Layer](./cache/caching-and-redis.md) — In-memory & optional Redis cache, cache-aside pattern (`wrap`), TTL expiration, and isolated key-value stores.

### ⏰ Background Tasks & Cron Scheduler
- [Task Scheduler](./tasks/task-scheduler.md) — Cron jobs (`schedule`), human-readable interval loops (`interval`), delayed timeouts (`after`), pause/resume/cancel controls, and error isolation.

### 🌐 Internationalization (i18n)
- [Internationalization](./i18n/internationalization.md) — Multi-language support, automatic Discord interaction locale resolution, dictionary file loading, and `ctx.t(...)` interpolation.

### 🩺 Health Checks & Diagnostics
- [Health Diagnostics & HTTP Probes](./health/health-checks.md) — Gateway status, DB latency, process memory stats, and zero-dependency HTTP server (`/health`, `/live`, `/ready`) for Kubernetes/Docker.

### 📊 Observability & Metrics
- [Prometheus Metrics](./metrics/prometheus-metrics.md) — Predefined bot counters, histograms, gauges, custom metrics registry, and Prometheus `/metrics` scrape endpoint.

### 🔀 Sharding & Cross-Process IPC
- [Sharding & IPC](./sharding/sharding-and-ipc.md) — Cross-shard event broadcasting (`client.sharding.broadcast`), cluster query aggregation (`broadcastEval`), and master coordinator routing.

### 📬 Rate-Limit Resilient Queue
- [Mass-Action Queue](./queue/mass-action-queue.md) — Concurrency control, delay pacing, automatic backoff on HTTP 429, and progress event tracking for bulk operations.

### 🎯 High-Level Events & Moderation Audit Logs
- [Event Diffing & Audit Logs](./events/high-level-events-and-audit-logs.md) — Synthesized events (`memberRoleAdd`, `voiceChannelSwitch`, `memberBoost`), plus race-condition tolerant `AuditLogMatcher`.

### 🎨 Fluent UI DSL & Inline Components
- [Components V2 & SmartContainer](./ui/components-v2.md) — First-class Discord Components V2 builders, `SmartContainer`, `ctx.replyV2`/`updateV2`, bitwise `MessageFlags`, and Voice Channel Status helpers.
- [Fluent UI & Inline Components](./ui/fluent-ui-and-inline-components.md) — `SmartEmbed` conditional fields, markdown formatting helpers, and inline button/select callbacks with automatic TTL and use-limit cleanup.
- [Custom Framework Emojis](./ui/custom-emojis.md) — Override built-in embed, paginator, and prompt button emojis with custom Discord emojis (`<:name:id>` / `<a:name:id>`).

### 🌐 External Webhooks
- [Webhook Ingestion Receiver](./webhooks/webhooks.md) — Top.gg vote webhooks, GitHub & Stripe HMAC-SHA256 signature verification, and custom webhook routes served on `HealthManager`.

### 🧪 Testing Harness
- [Bot Testing Harness](./testing/testing-harness.md) — `createTestClient`, `createMockCommandContext`, `createMockButtonContext`, and `createMockModalContext` under `cordcraft/testing`.
