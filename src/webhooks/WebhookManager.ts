import * as crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type * as http from 'node:http';
import type { BotClient } from '../core/BotClient.js';
import type {
  TopGGVotePayload,
  WebhookEvent,
  WebhookRequest,
  WebhookRouteOptions,
  WebhookVerificationConfig,
} from './types.js';

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getHeader(headers: http.IncomingHttpHeaders, name: string): string | undefined {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return val;
}

async function verifyWebhookRequest(
  req: WebhookRequest,
  config?: WebhookVerificationConfig,
): Promise<boolean> {
  if (!config || config.type === 'none') return true;

  switch (config.type) {
    case 'authorization': {
      const headerVal = getHeader(req.headers, config.header ?? 'authorization');
      if (!headerVal) return false;
      const expected = config.prefix ? `${config.prefix}${config.secret}` : config.secret;
      return timingSafeEqualString(headerVal, expected);
    }

    case 'github': {
      const signature = getHeader(req.headers, 'x-hub-signature-256');
      if (!signature) return false;
      const expected =
        'sha256=' +
        crypto.createHmac('sha256', config.secret).update(req.rawBody, 'utf8').digest('hex');
      return timingSafeEqualString(signature, expected);
    }

    case 'stripe': {
      const sigHeader = getHeader(req.headers, 'stripe-signature');
      if (!sigHeader) return false;

      const parts = new Map<string, string[]>();
      for (const segment of sigHeader.split(',')) {
        const [k, v] = segment.split('=');
        if (k && v) {
          const list = parts.get(k.trim()) ?? [];
          list.push(v.trim());
          parts.set(k.trim(), list);
        }
      }

      const timestamp = parts.get('t')?.[0];
      const v1Signatures = parts.get('v1') ?? [];
      if (!timestamp || v1Signatures.length === 0) return false;

      const tolerance = config.toleranceSeconds ?? 300;
      if (tolerance > 0) {
        const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
        if (Number.isNaN(age) || age > tolerance) return false;
      }

      const expected = crypto
        .createHmac('sha256', config.secret)
        .update(`${timestamp}.${req.rawBody}`, 'utf8')
        .digest('hex');

      return v1Signatures.some((sig) => timingSafeEqualString(sig, expected));
    }

    case 'hmac': {
      const headerVal = getHeader(req.headers, config.header);
      if (!headerVal) return false;
      const digest = crypto
        .createHmac(config.algorithm ?? 'sha256', config.secret)
        .update(req.rawBody, 'utf8')
        .digest('hex');
      const expected = config.prefix ? `${config.prefix}${digest}` : digest;
      return timingSafeEqualString(headerVal, expected);
    }

    case 'custom': {
      return Boolean(await config.verify(req));
    }
  }
}

function readRequestBody(req: http.IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', reject);
  });
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

/**
 * Lightweight, zero-dependency external webhook ingestion receiver.
 * Automatically integrates with `client.health.listen(port)` or can handle
 * incoming Node `http.IncomingMessage` requests directly.
 */
export class WebhookManager extends EventEmitter {
  private routes = new Map<string, WebhookRouteOptions<any>>();

  constructor(private readonly client?: BotClient) {
    super();
  }

  /**
   * Register a webhook route with optional signature verification.
   */
  register<T = any>(options: WebhookRouteOptions<T>): this {
    const normalized = normalizePath(options.path);
    this.routes.set(normalized, {
      ...options,
      path: normalized,
      name: options.name ?? normalized,
    });
    return this;
  }

  /**
   * Register a Top.gg vote webhook route (verifies `Authorization` header).
   * Emits `'topggVote'` with `(payload, event)` in addition to calling `handler`.
   */
  registerTopGG(
    secret: string,
    handler?: (vote: TopGGVotePayload, event: WebhookEvent<TopGGVotePayload>) => Promise<void> | void,
    path = '/webhooks/topgg',
  ): this {
    return this.register<TopGGVotePayload>({
      path,
      name: 'topggVote',
      verification: { type: 'authorization', secret },
      handler: async (event) => {
        if (handler) await handler(event.body, event);
      },
    });
  }

  /**
   * Register a GitHub webhook route (verifies `X-Hub-Signature-256` HMAC-SHA256).
   */
  registerGitHub(
    secret: string,
    handler?: (payload: any, event: WebhookEvent<any>) => Promise<void> | void,
    path = '/webhooks/github',
  ): this {
    return this.register({
      path,
      name: 'github',
      verification: { type: 'github', secret },
      handler: async (event) => {
        if (handler) await handler(event.body, event);
      },
    });
  }

  /**
   * Register a Stripe webhook route (verifies `Stripe-Signature` HMAC-SHA256).
   */
  registerStripe(
    secret: string,
    handler?: (payload: any, event: WebhookEvent<any>) => Promise<void> | void,
    path = '/webhooks/stripe',
    toleranceSeconds = 300,
  ): this {
    return this.register({
      path,
      name: 'stripe',
      verification: { type: 'stripe', secret, toleranceSeconds },
      handler: async (event) => {
        if (handler) await handler(event.body, event);
      },
    });
  }

  unregister(path: string): boolean {
    return this.routes.delete(normalizePath(path));
  }

  hasRoute(path: string): boolean {
    return this.routes.has(normalizePath(path));
  }

  listRoutes(): string[] {
    return Array.from(this.routes.keys());
  }

  /**
   * Handle an incoming Node HTTP request.
   * Returns `true` if the path matched a registered webhook route, `false` otherwise.
   */
  async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
    const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
    const route = this.routes.get(urlPath);
    if (!route) return false;

    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
      return true;
    }

    let rawBody: string;
    try {
      rawBody = await readRequestBody(req, route.maxBodyBytes ?? 1_048_576);
    } catch (err: any) {
      const status = err?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message ?? 'Invalid Body' }));
      return true;
    }

    const webhookReq: WebhookRequest = {
      path: urlPath,
      method,
      headers: req.headers,
      rawBody,
    };

    const valid = await verifyWebhookRequest(webhookReq, route.verification);
    if (!valid) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Invalid webhook signature or authorization' }));
      return true;
    }

    let body: any = rawBody;
    try {
      body = rawBody.length > 0 ? JSON.parse(rawBody) : {};
    } catch {
      body = rawBody;
    }

    const event: WebhookEvent = {
      name: route.name ?? urlPath,
      path: urlPath,
      method,
      headers: req.headers,
      rawBody,
      body,
    };

    try {
      if (route.handler) {
        await route.handler(event);
      }
      this.emit('webhook', event);
      if (route.name) {
        this.emit(route.name, event.body, event);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (err: any) {
      this.client?.logger?.error?.(err, `[Webhooks] Error handling webhook "${urlPath}"`);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Webhook handler error' }));
    }

    return true;
  }
}
