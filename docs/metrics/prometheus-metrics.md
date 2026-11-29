# 📊 Prometheus Metrics & Observability

CordCraft includes a built-in, zero-dependency Prometheus metrics collector and registry (`MetricsRegistry` / `client.metrics`) that exposes real-time telemetry on the diagnostic HTTP server (`GET /metrics`), ready to scrape into **Prometheus** and visualize with **Grafana**.

---

## 🌟 Standard Bot Metrics

The framework automatically instruments and tracks critical metrics out of the box:

| Metric Name | Type | Labels | Description |
| :--- | :--- | :--- | :--- |
| `cordcraft_commands_total` | Counter | `command`, `status` | Total executed commands (`status="success"` or `"error"`) |
| `cordcraft_command_duration_seconds` | Histogram | `command` | Command execution latency in seconds |
| `cordcraft_gateway_ping_ms` | Gauge | — | Current Discord WebSocket heartbeat latency in milliseconds |
| `cordcraft_guilds_count` | Gauge | — | Total number of servers the bot currently resides in |
| `cordcraft_users_count` | Gauge | — | Total number of cached users |
| `cordcraft_database_latency_ms` | Gauge | `driver` | Round-trip database query latency in milliseconds |

---

## 🌐 Scraping with Prometheus

Enable the HTTP probe server in `BotClient`:

```typescript
const client = new BotClient({
  health: {
    enabled: true,
    port: 8080,
  },
});
```

Configure your `prometheus.yml`:

```yaml
scrape_configs:
  - job_name: 'cordcraft_bot'
    scrape_interval: 15s
    static_configs:
      - targets: ['localhost:8080']
```

Scrape endpoint:
```http
GET http://localhost:8080/metrics
Content-Type: text/plain; version=0.0.4; charset=utf-8
```

---

## 🛠️ Registering Custom Metrics

Create domain-specific counters, gauges, or histograms:

```typescript
// 1. Counter (only increments)
const economyCoinsMinted = client.metrics.registerCounter({
  name: 'economy_coins_minted_total',
  help: 'Total economy currency minted by commands or daily rewards',
  labelNames: ['source'],
});

economyCoinsMinted.inc({ source: 'daily' }, 100);

// 2. Gauge (can go up and down)
const activeVoiceSessions = client.metrics.registerGauge({
  name: 'active_music_sessions',
  help: 'Number of active audio players streaming music',
});

activeVoiceSessions.inc();
activeVoiceSessions.dec();
activeVoiceSessions.set(5);

// 3. Histogram (measures duration or size distributions)
const apiCallDuration = client.metrics.registerHistogram({
  name: 'external_api_duration_seconds',
  help: 'Time spent calling external third-party REST APIs',
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5],
  labelNames: ['endpoint'],
});

apiCallDuration.observe({ endpoint: 'weather' }, 0.142);
```
