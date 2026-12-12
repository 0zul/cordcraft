# 🩺 Health Checks & Diagnostics HTTP Probe

CordCraft includes a built-in diagnostic and monitoring manager (`HealthManager` / `client.health`) equipped with an embedded lightweight HTTP probe server (`node:http`) designed for Kubernetes, Docker, uptime monitors, and production diagnostics with zero extra dependencies.

---

## 🌟 Highlights

- **Comprehensive Health Metrics**:
  - **Discord Gateway**: Connection status (`connected`, `connecting`, `disconnected`), WebSocket ping (`pingMs`), cached guilds, and cached users.
  - **Database Latency**: Active driver, connectivity test, round-trip query latency (`latencyMs`), and per-connection health when using multi-database routing.
  - **Process Memory**: RSS, Heap Used, and Heap Total in megabytes (`rssMB`, `heapUsedMB`, `heapTotalMB`).
  - **Uptime & Runtime Info**: Process uptime (`uptimeSeconds`), runtime (`bun` or `node`), platform, PID, cache driver, and active task counts.
- **Embedded Zero-Dependency HTTP Probe**:
  - `/health` — Full diagnostic JSON payload with HTTP 200 (`healthy` / `degraded`) or HTTP 503 (`unhealthy`).
  - `/live` — Kubernetes liveness probe (`text/plain` `OK`).
  - `/ready` — Kubernetes readiness probe (`text/plain` status; 200 when healthy/degraded, 503 when unhealthy).
  - `/metrics` — Prometheus metrics scrape endpoint (`text/plain; version=0.0.4; charset=utf-8`).

---

## ⚙️ Starting the HTTP Probe Server

Call `client.health.listen(...)` after creating your `BotClient`. When `client.stop()` is called, the HTTP server closes gracefully.

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
});

// Start on port 8080 (or pass options for custom host/path)
client.health.listen({
  port: 8080,
  host: '0.0.0.0', // optional (default '0.0.0.0')
  path: '/health', // optional (default '/health')
});

await client.start(process.env.DISCORD_TOKEN);
```

---

## 🌐 HTTP Endpoints

### 1. `GET /health`
Returns the complete diagnostic JSON report (`HTTP 200` when `healthy` or `degraded`, `HTTP 503` when `unhealthy`).

**Example Response (`HTTP 200 OK`):**
```json
{
  "status": "healthy",
  "timestamp": "2026-11-29T19:00:00.000Z",
  "uptimeSeconds": 3600,
  "checks": {
    "discord": {
      "status": "connected",
      "pingMs": 42,
      "guilds": 150,
      "users": 12400
    },
    "database": {
      "status": "connected",
      "driver": "postgres",
      "latencyMs": 4
    },
    "memory": {
      "rssMB": 85.24,
      "heapUsedMB": 48.12,
      "heapTotalMB": 62.5
    },
    "system": {
      "runtime": "node",
      "platform": "linux",
      "pid": 12345
    },
    "cache": {
      "driver": "memory"
    },
    "tasks": {
      "total": 2,
      "running": 2
    }
  }
}
```

### 2. `GET /live`
Lightweight probe returning `text/plain` body `OK` (`HTTP 200`). Useful for Kubernetes Liveness probes to detect process deadlocks.

### 3. `GET /ready`
Readiness probe running `client.health.check()` to verify that both Discord and the database are connected. Returns `text/plain` with the current status (`HTTP 200` for `healthy`/`degraded`, `HTTP 503` for `unhealthy`).

### 4. `GET /metrics`
Returns Prometheus-formatted metrics from `client.metrics.toPrometheusText()`.

---

## 🔍 Programmatic Health Inquiries

You can query health status directly in your bot commands or logging pipelines:

```typescript
import { defineCommand } from 'cordcraft';

export const statsCommand = defineCommand({
  name: 'stats',
  description: 'View bot system diagnostics',
  run: async (ctx) => {
    const health = await ctx.client.health.check();

    await ctx.replySuccess(
      '📊 System Diagnostics',
      [
        `**Status**: ${health.status.toUpperCase()}`,
        `**Discord WS**: ${health.checks.discord.pingMs}ms (${health.checks.discord.status})`,
        `**Database**: ${health.checks.database.latencyMs ?? 'N/A'}ms (${health.checks.database.driver})`,
        `**Memory RSS**: ${health.checks.memory.rssMB} MB`,
        `**Heap Used**: ${health.checks.memory.heapUsedMB} MB`,
        `**Uptime**: ${Math.floor(health.uptimeSeconds / 60)} minutes`,
      ].join('\n'),
    );
  },
});
```
