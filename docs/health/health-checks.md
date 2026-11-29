# 🩺 Health Checks & Diagnostics HTTP Probe

CordCraft includes a built-in diagnostic and monitoring manager (`HealthManager` / `client.health`) equipped with an embedded lightweight HTTP probe server (`node:http`) designed for Kubernetes, Docker, uptime monitors, and production diagnostics with zero extra dependencies.

---

## 🌟 Highlights

- **Comprehensive Health Metrics**:
  - **Discord Gateway**: Connection status (`connected`, `connecting`, `disconnected`), WebSocket ping, guild count, shard status.
  - **Database Latency**: Active driver, connectivity test, and round-trip query latency (in milliseconds).
  - **Process Memory**: RSS, Heap Used, Heap Total, and External memory allocations in megabytes.
  - **Uptime & Node Info**: Process uptime, Node/Bun runtime version, and timestamp.
- **Embedded Zero-Dependency HTTP Probe**:
  - `/health` — Full diagnostic JSON payload with HTTP 200 (healthy) or HTTP 503 (unhealthy).
  - `/live` — Kubernetes liveness probe (checks process responsiveness).
  - `/ready` — Kubernetes readiness probe (checks Discord gateway readiness).
- **Custom Health Checkers**: Register domain-specific custom probes (e.g. Redis, internal microservices).

---

## ⚙️ Configuration

Configure the diagnostic HTTP server in your `BotClient` options:

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  health: {
    enabled: true,
    port: 8080,
    host: '0.0.0.0', // optional (default '0.0.0.0')
    endpoint: '/health', // optional (default '/health')
  },
});
```

When the client starts (`client.start(...)`), the HTTP health probe starts automatically. When `client.stop()` is called, it closes gracefully.

---

## 🌐 HTTP Endpoints

### 1. `GET /health`
Returns the complete status of all subsystems.

**Example Response (`HTTP 200 OK`):**
```json
{
  "status": "healthy",
  "uptime": 3600.42,
  "timestamp": "2026-11-29T19:00:00.000Z",
  "discord": {
    "status": "connected",
    "ping": 42,
    "guilds": 150,
    "user": "CordCraftBot#1234",
    "shards": 1
  },
  "database": {
    "status": "connected",
    "driver": "postgres",
    "latency": 3.8
  },
  "memory": {
    "rss": "85.24 MB",
    "heapUsed": "48.12 MB",
    "heapTotal": "62.50 MB"
  },
  "custom": {}
}
```

### 2. `GET /live`
Lightweight probe returning `{"status":"ok"}`. Useful for Kubernetes Liveness probes to detect process deadlocks.

### 3. `GET /ready`
Readiness probe verifying that the Discord client is logged in and connected to the gateway. Returns `HTTP 200` when ready, or `HTTP 503` if still connecting/disconnected.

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
        `**Discord WS**: ${health.discord.ping}ms (${health.discord.status})`,
        `**Database**: ${health.database.latency}ms (${health.database.driver})`,
        `**Memory RSS**: ${health.memory.rss}`,
        `**Heap Used**: ${health.memory.heapUsed}`,
        `**Uptime**: ${Math.floor(health.uptime / 60)} minutes`,
      ].join('\n')
    );
  },
});
```

---

## 🛠️ Adding Custom Health Checks

Register custom health checks to monitor external APIs or queues:

```typescript
client.health.registerCheck('redis', async () => {
  const isHealthy = await myRedisClient.ping() === 'PONG';
  return {
    healthy: isHealthy,
    details: { service: 'Redis Cache' },
  };
});
```
