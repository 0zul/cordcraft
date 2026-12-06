export type HealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface DiscordHealth {
  status: 'connected' | 'connecting' | 'disconnected';
  pingMs: number;
  guilds: number;
  users: number;
}

export interface DatabaseConnectionHealth {
  status: 'connected' | 'disconnected';
  driver: string;
  latencyMs?: number;
}

export interface DatabaseHealth {
  status: 'connected' | 'disconnected';
  driver: string;
  latencyMs?: number;
  /** Per-connection health diagnostics when multiple database connections are configured */
  connections?: Record<string, DatabaseConnectionHealth>;
}

export interface MemoryHealth {
  rssMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
}

export interface HealthCheckResult {
  status: HealthStatus;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    discord: DiscordHealth;
    database: DatabaseHealth;
    memory: MemoryHealth;
    system: {
      runtime: string;
      platform: string;
      pid: number;
    };
    cache?: {
      driver: string;
    };
    tasks?: {
      total: number;
      running: number;
    };
  };
}

export interface HealthServerOptions {
  port: number;
  host?: string;
  /** Endpoint path (defaults to '/health') */
  path?: string;
}
