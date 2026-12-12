import type { MetricOptions, HistogramOptions, IMetric, MetricLabels } from './types.js';

function formatLabels(labels?: MetricLabels): string {
  if (!labels || Object.keys(labels).length === 0) return '';
  const entries = Object.entries(labels)
    .filter(([_, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`);
  return entries.length > 0 ? `{${entries.join(',')}}` : '';
}

function labelsKey(labels?: MetricLabels): string {
  if (!labels) return '';
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join('|');
}

export class Counter implements IMetric {
  readonly type = 'counter';
  readonly name: string;
  readonly help: string;
  readonly labelNames: string[];
  private values = new Map<string, { labels: MetricLabels; value: number }>();

  constructor(options: MetricOptions) {
    this.name = options.name;
    this.help = options.help;
    this.labelNames = options.labelNames ?? [];
  }

  inc(labels?: MetricLabels, value = 1): void {
    if (value < 0) throw new Error('Counter cannot be incremented by a negative value');
    const key = labelsKey(labels);
    const current = this.values.get(key);
    if (current) {
      current.value += value;
    } else {
      this.values.set(key, { labels: labels ?? {}, value });
    }
  }

  get(labels?: MetricLabels): number {
    return this.values.get(labelsKey(labels))?.value ?? 0;
  }

  reset(): void {
    this.values.clear();
  }

  toPrometheusLines(): string[] {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} counter`,
    ];
    if (this.values.size === 0) {
      lines.push(`${this.name} 0`);
    } else {
      for (const entry of this.values.values()) {
        lines.push(`${this.name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }
    return lines;
  }
}

export class Gauge implements IMetric {
  readonly type = 'gauge';
  readonly name: string;
  readonly help: string;
  readonly labelNames: string[];
  private values = new Map<string, { labels: MetricLabels; value: number }>();

  constructor(options: MetricOptions) {
    this.name = options.name;
    this.help = options.help;
    this.labelNames = options.labelNames ?? [];
  }

  set(labels: MetricLabels | undefined, value: number): void;
  set(value: number): void;
  set(labelsOrValue?: MetricLabels | number, maybeValue?: number): void {
    let labels: MetricLabels = {};
    let value = 0;

    if (typeof labelsOrValue === 'number') {
      value = labelsOrValue;
    } else {
      labels = labelsOrValue ?? {};
      value = maybeValue ?? 0;
    }

    const key = labelsKey(labels);
    this.values.set(key, { labels, value });
  }

  inc(labels?: MetricLabels, value = 1): void {
    const key = labelsKey(labels);
    const current = this.values.get(key);
    if (current) {
      current.value += value;
    } else {
      this.values.set(key, { labels: labels ?? {}, value });
    }
  }

  dec(labels?: MetricLabels, value = 1): void {
    this.inc(labels, -value);
  }

  get(labels?: MetricLabels): number {
    return this.values.get(labelsKey(labels))?.value ?? 0;
  }

  reset(): void {
    this.values.clear();
  }

  toPrometheusLines(): string[] {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} gauge`,
    ];
    if (this.values.size === 0) {
      lines.push(`${this.name} 0`);
    } else {
      for (const entry of this.values.values()) {
        lines.push(`${this.name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }
    return lines;
  }
}

export class Histogram implements IMetric {
  readonly type = 'histogram';
  readonly name: string;
  readonly help: string;
  readonly labelNames: string[];
  readonly buckets: number[];

  private state = new Map<
    string,
    {
      labels: MetricLabels;
      bucketCounts: Map<number, number>;
      count: number;
      sum: number;
    }
  >();

  constructor(options: HistogramOptions) {
    this.name = options.name;
    this.help = options.help;
    this.labelNames = options.labelNames ?? [];
    this.buckets = (options.buckets ?? [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]).sort(
      (a, b) => a - b
    );
  }

  observe(labels: MetricLabels | undefined, value: number): void;
  observe(value: number): void;
  observe(labelsOrValue?: MetricLabels | number, maybeValue?: number): void {
    let labels: MetricLabels = {};
    let value = 0;

    if (typeof labelsOrValue === 'number') {
      value = labelsOrValue;
    } else {
      labels = labelsOrValue ?? {};
      value = maybeValue ?? 0;
    }

    const key = labelsKey(labels);
    let entry = this.state.get(key);
    if (!entry) {
      entry = {
        labels,
        bucketCounts: new Map(this.buckets.map((b) => [b, 0])),
        count: 0,
        sum: 0,
      };
      this.state.set(key, entry);
    }

    entry.count += 1;
    entry.sum += value;

    for (const b of this.buckets) {
      if (value <= b) {
        entry.bucketCounts.set(b, (entry.bucketCounts.get(b) ?? 0) + 1);
      }
    }
  }

  toPrometheusLines(): string[] {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} histogram`,
    ];

    for (const entry of this.state.values()) {
      for (const b of this.buckets) {
        const count = entry.bucketCounts.get(b) ?? 0;
        const bLabels = { ...entry.labels, le: String(b) };
        lines.push(`${this.name}_bucket${formatLabels(bLabels)} ${count}`);
      }
      const infLabels = { ...entry.labels, le: '+Inf' };
      lines.push(`${this.name}_bucket${formatLabels(infLabels)} ${entry.count}`);
      lines.push(`${this.name}_sum${formatLabels(entry.labels)} ${entry.sum}`);
      lines.push(`${this.name}_count${formatLabels(entry.labels)} ${entry.count}`);
    }

    return lines;
  }
}

export class MetricsRegistry {
  private metrics = new Map<string, IMetric>();

  // Standard predefined bot metrics
  readonly commandsTotal: Counter;
  readonly commandDurationSeconds: Histogram;
  readonly gatewayPingMs: Gauge;
  readonly guildsCount: Gauge;
  readonly usersCount: Gauge;
  readonly dbLatencyMs: Gauge;

  constructor() {
    this.commandsTotal = this.registerCounter({
      name: 'cordcraft_commands_total',
      help: 'Total count of executed commands partitioned by command and status',
      labelNames: ['command', 'status'],
    });

    this.commandDurationSeconds = this.registerHistogram({
      name: 'cordcraft_command_duration_seconds',
      help: 'Execution duration of commands in seconds',
      labelNames: ['command'],
      buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    });

    this.gatewayPingMs = this.registerGauge({
      name: 'cordcraft_gateway_ping_ms',
      help: 'Current Discord WebSocket heartbeat latency in milliseconds',
    });

    this.guildsCount = this.registerGauge({
      name: 'cordcraft_guilds_count',
      help: 'Total number of guilds the bot is currently in',
    });

    this.usersCount = this.registerGauge({
      name: 'cordcraft_users_count',
      help: 'Total cached users across all visible guilds',
    });

    this.dbLatencyMs = this.registerGauge({
      name: 'cordcraft_database_latency_ms',
      help: 'Database query response time in milliseconds',
      labelNames: ['driver'],
    });
  }

  registerCounter(options: MetricOptions): Counter {
    const counter = new Counter(options);
    this.metrics.set(options.name, counter);
    return counter;
  }

  registerGauge(options: MetricOptions): Gauge {
    const gauge = new Gauge(options);
    this.metrics.set(options.name, gauge);
    return gauge;
  }

  registerHistogram(options: HistogramOptions): Histogram {
    const histogram = new Histogram(options);
    this.metrics.set(options.name, histogram);
    return histogram;
  }

  getMetric(name: string): IMetric | undefined {
    return this.metrics.get(name);
  }

  toPrometheusText(): string {
    const lines: string[] = [];
    for (const metric of this.metrics.values()) {
      lines.push(...metric.toPrometheusLines());
    }
    return lines.join('\n') + '\n';
  }

  resetAll(): void {
    for (const metric of this.metrics.values()) {
      if (metric instanceof Counter || metric instanceof Gauge) {
        metric.reset();
      }
    }
  }
}
