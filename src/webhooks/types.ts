import type * as http from 'node:http';

export interface WebhookRequest {
  path: string;
  method: string;
  headers: http.IncomingHttpHeaders;
  rawBody: string;
}

export type WebhookVerificationConfig =
  | { type: 'none' }
  | {
      type: 'authorization';
      secret: string;
      /** Header name to inspect (defaults to 'authorization') */
      header?: string;
      /** Optional expected prefix such as 'Bearer ' */
      prefix?: string;
    }
  | {
      type: 'github';
      secret: string;
    }
  | {
      type: 'stripe';
      secret: string;
      /** Max allowed signature age in seconds (defaults to 300 = 5 minutes; set 0 to disable) */
      toleranceSeconds?: number;
    }
  | {
      type: 'hmac';
      secret: string;
      header: string;
      /** Hash algorithm (defaults to 'sha256') */
      algorithm?: string;
      /** Optional prefix before hex digest (e.g. 'sha256=') */
      prefix?: string;
    }
  | {
      type: 'custom';
      verify: (req: WebhookRequest) => boolean | Promise<boolean>;
    };

export interface WebhookEvent<T = any> {
  name: string;
  path: string;
  method: string;
  headers: http.IncomingHttpHeaders;
  rawBody: string;
  body: T;
}

export interface WebhookRouteOptions<T = any> {
  /** HTTP path (e.g. '/webhooks/topgg') */
  path: string;
  /** Optional logical event name emitted on WebhookManager */
  name?: string;
  /** Signature or token verification strategy */
  verification?: WebhookVerificationConfig;
  /** Maximum accepted request payload size in bytes (defaults to 1_048_576 = 1 MiB) */
  maxBodyBytes?: number;
  /** Handler invoked when a verified webhook arrives */
  handler?: (event: WebhookEvent<T>) => Promise<void> | void;
}

export interface TopGGVotePayload {
  bot?: string;
  user: string;
  type: 'upvote' | 'test';
  isWeekend?: boolean;
  query?: string;
}
