export type MetricType = 'counter' | 'gauge' | 'histogram';

export type MetricLabels = Record<string, string | number>;

export interface MetricOptions {
  name: string;
  help: string;
  labelNames?: string[];
}

export interface HistogramOptions extends MetricOptions {
  buckets?: number[];
}

export interface IMetric {
  readonly name: string;
  readonly help: string;
  readonly type: MetricType;
  readonly labelNames: string[];
  toPrometheusLines(): string[];
}
