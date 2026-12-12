import * as http from 'node:http';
import type { BotClient } from '../core/BotClient.js';
import type { HealthCheckResult, HealthServerOptions, HealthStatus } from './types.js';

export class HealthManager {
  private server?: http.Server;

  constructor(private readonly client?: BotClient) {}

  /**
   * Perform comprehensive diagnostic health check across all bot subsystems.
   */
  async check(): Promise<HealthCheckResult> {
    const mem = process.memoryUsage();
    const toMB = (bytes: number) => Math.round((bytes / 1024 / 1024) * 100) / 100;

    // 1. Discord Gateway Check
    const wsStatus = this.client?.ws?.status ?? -1;
    let discordState: 'connected' | 'connecting' | 'disconnected' = 'disconnected';
    if (wsStatus === 0) discordState = 'connected';
    else if (wsStatus >= 1 && wsStatus <= 4) discordState = 'connecting';

    const discordHealth = {
      status: discordState,
      pingMs: this.client?.ws?.ping ?? -1,
      guilds: this.client?.guilds?.cache?.size ?? 0,
      users: this.client?.users?.cache?.size ?? 0,
    };

    // 2. Database Check (supports both single and multi-database setups)
    let dbStatus: 'connected' | 'disconnected' = 'disconnected';
    let latencyMs: number | undefined;
    let connectionsHealth:
      | Record<string, { status: 'connected' | 'disconnected'; driver: string; latencyMs?: number }>
      | undefined;

    if (this.client?.database) {
      const db = this.client.database;
      const isMulti = typeof db.isMultiDatabase === 'boolean' && db.isMultiDatabase;

      if (isMulti && typeof db.listConnections === 'function') {
        connectionsHealth = {};
        let allConnected = true;
        let maxLatency = 0;

        for (const connName of db.listConnections()) {
          const conn = db.use(connName);
          if (conn.isConnected()) {
            const start = Date.now();
            try {
              await conn.getKeyValueStore('__health__').get('__ping__');
            } catch {
              // Latency still recorded on error
            }
            const connLatency = Date.now() - start;
            if (connLatency > maxLatency) maxLatency = connLatency;
            connectionsHealth[connName] = {
              status: 'connected',
              driver: conn.driver,
              latencyMs: connLatency,
            };
          } else {
            allConnected = false;
            connectionsHealth[connName] = {
              status: 'disconnected',
              driver: conn.driver,
            };
          }
        }

        dbStatus = allConnected ? 'connected' : 'disconnected';
        latencyMs = allConnected ? maxLatency : undefined;
      } else if (db.isConnected()) {
        dbStatus = 'connected';
        const start = Date.now();
        try {
          // Attempt a fast ping or simple read
          await db.getKeyValueStore('__health__').get('__ping__');
          latencyMs = Date.now() - start;
        } catch {
          latencyMs = Date.now() - start;
        }
      }
    }

    const databaseHealth = {
      status: dbStatus,
      driver: this.client?.database?.driver ?? 'none',
      latencyMs,
      ...(connectionsHealth ? { connections: connectionsHealth } : {}),
    };

    // 3. Memory & System
    const memoryHealth = {
      rssMB: toMB(mem.rss),
      heapUsedMB: toMB(mem.heapUsed),
      heapTotalMB: toMB(mem.heapTotal),
    };

    // 4. Overall Health Status Decision
    let overallStatus: HealthStatus = 'healthy';
    if (dbStatus === 'disconnected' || discordState === 'disconnected') {
      overallStatus = 'unhealthy';
    } else if (discordHealth.pingMs > 500 || (latencyMs !== undefined && latencyMs > 500)) {
      overallStatus = 'degraded';
    }

    // Optional subsystem checks
    const tasks = (this.client as any)?.tasks;
    const taskSummary = tasks?.list
      ? {
          total: tasks.list().length,
          running: tasks.list().filter((t: any) => t.status === 'running').length,
        }
      : undefined;

    const cache = (this.client as any)?.cache;

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        discord: discordHealth,
        database: databaseHealth,
        memory: memoryHealth,
        system: {
          runtime: (process as any).isBun ? 'bun' : 'node',
          platform: process.platform,
          pid: process.pid,
        },
        cache: cache ? { driver: cache.driver } : undefined,
        tasks: taskSummary,
      },
    };
  }

  /**
   * Start a lightweight, zero-dependency HTTP server to serve `/health` probes.
   * Perfect for Docker HEALTHCHECK, Kubernetes liveness/readiness probes, and monitoring.
   */
  listen(portOrOptions: number | HealthServerOptions): http.Server {
    const options: HealthServerOptions =
      typeof portOrOptions === 'number' ? { port: portOrOptions } : portOrOptions;

    const endpointPath = options.path ?? '/health';

    this.server = http.createServer(async (req, res) => {
      const url = req.url?.split('?')[0];

      if (url === endpointPath || url === '/health') {
        const health = await this.check();
        const statusCode = health.status === 'unhealthy' ? 503 : 200;

        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(health, null, 2));
      } else if (url === '/live') {
        // Kubernetes liveness probe
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
      } else if (url === '/ready') {
        // Kubernetes readiness probe
        const health = await this.check();
        const statusCode = health.status === 'unhealthy' ? 503 : 200;
        res.writeHead(statusCode, { 'Content-Type': 'text/plain' });
        res.end(health.status);
      } else if (url === '/metrics') {
        // Prometheus metrics scrape endpoint
        const metricsText = (this.client as any)?.metrics?.toPrometheusText() ?? '';
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        res.end(metricsText);
      } else {
        const webhooks = (this.client as any)?.webhooks;
        if (webhooks && (await webhooks.handleRequest(req, res))) {
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
    });

    this.server.listen(options.port, options.host ?? '0.0.0.0', () => {
      if (this.client?.logger) {
        this.client.logger.info(`[Health] Diagnostic HTTP probe listening on port ${options.port}${endpointPath}`);
      }
    });

    return this.server;
  }

  /**
   * Close the active HTTP probe server.
   */
  async closeHttpServer(): Promise<void> {
    if (this.server) {
      await new Promise<void>((resolve) => {
        this.server!.close(() => resolve());
      });
      this.server = undefined;
    }
  }
}
