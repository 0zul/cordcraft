# 🌐 External Webhook Ingestion (`client.webhooks`)

CordCraft includes a zero-dependency **WebhookManager** (`client.webhooks`) that plugs directly into the `client.health.listen(...)` HTTP server to receive and verify external webhooks from **Top.gg**, **GitHub**, **Stripe**, or custom HMAC/Bearer services.

---

## 🌟 Built-in Verifiers

| Helper / Strategy | Header Verified | Algorithm |
| :--- | :--- | :--- |
| `registerTopGG(secret, handler)` | `Authorization` | Timing-safe secret match |
| `registerGitHub(secret, handler)` | `X-Hub-Signature-256` | HMAC-SHA256 (`sha256=<hex>`) |
| `registerStripe(secret, handler)` | `Stripe-Signature` | HMAC-SHA256 on `t.<rawBody>` + timestamp tolerance |
| `verification: { type: 'hmac', ... }` | Custom header | Configurable HMAC algorithm & prefix |
| `verification: { type: 'authorization', ... }` | Custom header | Timing-safe token/prefix match |
| `verification: { type: 'custom', verify }` | Any | Custom async verification callback |

---

## 🚀 Usage

Start the HTTP server with `client.health.listen(port)` and register your webhook routes:

```typescript
import { BotClient } from 'cordcraft';

const client = new BotClient();

// 1. Top.gg vote listener (POST /webhooks/topgg)
client.webhooks.registerTopGG(process.env.TOPGG_SECRET!, async (vote) => {
  client.logger.info(`User ${vote.user} voted! (weekend: ${vote.isWeekend})`);
  // Reward coins/XP in your database
});

// 2. GitHub release webhook (POST /webhooks/github)
client.webhooks.registerGitHub(process.env.GITHUB_WEBHOOK_SECRET!, async (payload) => {
  if (payload.action === 'published') {
    client.logger.info(`New release published: ${payload.release.tag_name}`);
  }
});

// 3. Stripe checkout webhook (POST /webhooks/stripe)
client.webhooks.registerStripe(process.env.STRIPE_WEBHOOK_SECRET!, async (event) => {
  if (event.type === 'checkout.session.completed') {
    client.logger.info('Premium checkout completed!');
  }
});

// 4. Custom HMAC webhook
client.webhooks.register({
  path: '/webhooks/custom',
  name: 'customEvent',
  verification: {
    type: 'hmac',
    secret: process.env.CUSTOM_SECRET!,
    header: 'x-signature',
    algorithm: 'sha256',
    prefix: 'sha256=',
  },
  handler: async (event) => {
    console.log('Verified payload:', event.body);
  },
});

// Serves /health, /live, /ready, /metrics, AND all registered webhook paths
client.health.listen(8080);
```

---

## 🔔 Event Emitter API

Every verified webhook also emits events on `client.webhooks`:

```typescript
client.webhooks.on('topggVote', (vote, event) => {
  console.log(`Upvote from ${vote.user}`);
});

client.webhooks.on('webhook', (event) => {
  console.log(`Received webhook on ${event.path}`);
});
```
