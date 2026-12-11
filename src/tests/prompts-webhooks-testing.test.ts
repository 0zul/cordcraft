import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { TextInputStyle } from 'discord.js';
import {
  defineCommand,
  HealthManager,
  WebhookManager,
  createTestClient,
  createMockCommandContext,
  createMockButtonContext,
  createMockModalContext,
} from '../index.js';

function createFakeHttpReq(
  url: string,
  method: string,
  headers: Record<string, string>,
  body: string,
) {
  const req = new EventEmitter() as any;
  req.url = url;
  req.method = method;
  req.headers = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );

  // Deliver body asynchronously on next microtask/tick after listeners attach
  queueMicrotask(() => {
    if (body.length > 0) {
      req.emit('data', Buffer.from(body, 'utf8'));
    }
    req.emit('end');
  });

  return req;
}

function createFakeHttpRes() {
  let statusCode = 0;
  let responseHeaders: Record<string, string> = {};
  let responseBody = '';
  let resolveDone!: () => void;
  const done = new Promise<void>((r) => {
    resolveDone = r;
  });

  const res: any = {
    writeHead(status: number, headers: Record<string, string>) {
      statusCode = status;
      responseHeaders = headers;
    },
    end(data?: string) {
      responseBody = data ?? '';
      resolveDone();
    },
  };

  return {
    res,
    done,
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return responseHeaders;
    },
    get body() {
      return responseBody;
    },
  };
}

describe('Interactive Prompts (ctx.confirm & ctx.askModal)', () => {
  test('ctx.confirm: resolves true when author clicks Confirm and disables buttons', async () => {
    const { ctx, recorded } = createMockCommandContext(undefined, {
      simulateConfirm: 'confirm',
    });

    const ok = await ctx.confirm({
      title: 'Delete Account?',
      description: 'This cannot be undone.',
      confirmMessage: 'Deleted!',
    });

    assert.strictEqual(ok, true);
    assert.strictEqual(recorded.replies.length, 1);
    assert.strictEqual(recorded.updates.length, 1);
    assert.strictEqual(recorded.updates[0].content, 'Deleted!');
  });

  test('ctx.confirm: resolves false when author clicks Cancel', async () => {
    const { ctx, recorded } = createMockCommandContext(undefined, {
      simulateConfirm: 'cancel',
    });

    const ok = await ctx.confirm('Are you sure?');
    assert.strictEqual(ok, false);
    assert.strictEqual(recorded.updates.length, 1);
  });

  test('ctx.confirm: resolves false and disables buttons on timeout', async () => {
    const { ctx, recorded } = createMockCommandContext(undefined, {
      simulateConfirm: 'timeout',
    });

    const ok = await ctx.confirm({
      description: 'Proceed?',
      timeoutMessage: 'Timed out.',
    });

    assert.strictEqual(ok, false);
    assert.strictEqual(recorded.edits.length, 1);
    assert.strictEqual(recorded.edits[0].content, 'Timed out.');
  });

  test('ctx.askModal: shows declarative modal and returns ModalContext with submitted fields', async () => {
    const { ctx, recorded } = createMockCommandContext(undefined, {
      simulateModalFields: { reason: 'Spamming links' },
    });

    const modalCtx = await ctx.askModal({
      title: 'Ban User',
      fields: [
        {
          customId: 'reason',
          label: 'Reason',
          style: TextInputStyle.Paragraph,
          required: true,
        },
      ],
    });

    assert.ok(modalCtx !== null);
    assert.strictEqual(recorded.modalsShown.length, 1);
    assert.strictEqual(modalCtx.getText('reason'), 'Spamming links');

    await modalCtx.replySuccess('Banned', `Reason: ${modalCtx.getText('reason')}`);
    assert.strictEqual(recorded.replies.length, 1);
  });

  test('ctx.askModal: returns null when modal submission times out', async () => {
    const { ctx } = createMockCommandContext(undefined, {
      simulateModalFields: null,
    });

    const modalCtx = await ctx.askModal({
      title: 'Feedback',
      fields: [{ customId: 'msg', label: 'Message' }],
    });

    assert.strictEqual(modalCtx, null);
  });
});

describe('WebhookManager & HealthManager HTTP Integration', () => {
  test('Top.gg webhook: verifies Authorization header and emits topggVote', async () => {
    const webhooks = new WebhookManager();
    let receivedUser = '';
    let emittedUser = '';

    webhooks.registerTopGG('topgg-secret-123', async (vote) => {
      receivedUser = vote.user;
    });
    webhooks.on('topggVote', (vote) => {
      emittedUser = vote.user;
    });

    // Valid request
    const payload = JSON.stringify({ bot: '999', user: '123456', type: 'upvote', isWeekend: true });
    const req = createFakeHttpReq('/webhooks/topgg', 'POST', { authorization: 'topgg-secret-123' }, payload);
    const fake = createFakeHttpRes();
    const handled = await webhooks.handleRequest(req, fake.res);
    await fake.done;

    assert.strictEqual(handled, true);
    assert.strictEqual(fake.statusCode, 200);
    assert.strictEqual(receivedUser, '123456');
    assert.strictEqual(emittedUser, '123456');

    // Invalid secret -> 401
    const badReq = createFakeHttpReq('/webhooks/topgg', 'POST', { authorization: 'wrong' }, payload);
    const badRes = createFakeHttpRes();
    await webhooks.handleRequest(badReq, badRes.res);
    await badRes.done;
    assert.strictEqual(badRes.statusCode, 401);
  });

  test('GitHub webhook: verifies X-Hub-Signature-256 HMAC-SHA256', async () => {
    const webhooks = new WebhookManager();
    const secret = 'gh-secret-key';
    let releaseTag = '';

    webhooks.registerGitHub(secret, async (payload) => {
      releaseTag = payload.release?.tag_name ?? '';
    });

    const rawBody = JSON.stringify({ action: 'published', release: { tag_name: 'v1.0.0' } });
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    const req = createFakeHttpReq('/webhooks/github', 'POST', { 'x-hub-signature-256': sig }, rawBody);
    const fake = createFakeHttpRes();
    await webhooks.handleRequest(req, fake.res);
    await fake.done;

    assert.strictEqual(fake.statusCode, 200);
    assert.strictEqual(releaseTag, 'v1.0.0');

    // Tampered payload -> 401
    const badReq = createFakeHttpReq(
      '/webhooks/github',
      'POST',
      { 'x-hub-signature-256': sig },
      rawBody + ' ',
    );
    const badRes = createFakeHttpRes();
    await webhooks.handleRequest(badReq, badRes.res);
    await badRes.done;
    assert.strictEqual(badRes.statusCode, 401);
  });

  test('Stripe webhook: verifies Stripe-Signature timestamp + v1 HMAC', async () => {
    const webhooks = new WebhookManager();
    const secret = 'whsec_test_123';
    let eventType = '';

    webhooks.registerStripe(secret, async (payload) => {
      eventType = payload.type;
    });

    const rawBody = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const ts = Math.floor(Date.now() / 1000);
    const v1 = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');

    const req = createFakeHttpReq(
      '/webhooks/stripe',
      'POST',
      { 'stripe-signature': `t=${ts},v1=${v1}` },
      rawBody,
    );
    const fake = createFakeHttpRes();
    await webhooks.handleRequest(req, fake.res);
    await fake.done;

    assert.strictEqual(fake.statusCode, 200);
    assert.strictEqual(eventType, 'checkout.session.completed');

    // Expired timestamp -> 401
    const oldTs = ts - 600;
    const oldV1 = crypto.createHmac('sha256', secret).update(`${oldTs}.${rawBody}`).digest('hex');
    const expiredReq = createFakeHttpReq(
      '/webhooks/stripe',
      'POST',
      { 'stripe-signature': `t=${oldTs},v1=${oldV1}` },
      rawBody,
    );
    const expiredRes = createFakeHttpRes();
    await webhooks.handleRequest(expiredReq, expiredRes.res);
    await expiredRes.done;
    assert.strictEqual(expiredRes.statusCode, 401);
  });

  test('rejects non-POST with 405 and oversized bodies with 413', async () => {
    const webhooks = new WebhookManager();
    webhooks.register({ path: '/webhooks/small', maxBodyBytes: 10 });

    const getReq = createFakeHttpReq('/webhooks/small', 'GET', {}, '');
    const getRes = createFakeHttpRes();
    await webhooks.handleRequest(getReq, getRes.res);
    await getRes.done;
    assert.strictEqual(getRes.statusCode, 405);

    const bigReq = createFakeHttpReq('/webhooks/small', 'POST', {}, '0123456789012345');
    const bigRes = createFakeHttpRes();
    await webhooks.handleRequest(bigReq, bigRes.res);
    await bigRes.done;
    assert.strictEqual(bigRes.statusCode, 413);
  });

  test('HealthManager routes registered webhook paths through BotClient.webhooks', async () => {
    const client = createTestClient();
    let seen = false;
    client.webhooks.registerTopGG('secret', () => {
      seen = true;
    });

    const health = new HealthManager(client);
    const server = health.listen({ port: 19895 });

    const req = createFakeHttpReq(
      '/webhooks/topgg',
      'POST',
      { authorization: 'secret' },
      JSON.stringify({ user: '42', type: 'upvote' }),
    );
    const fake = createFakeHttpRes();
    server.emit('request', req, fake.res);
    await fake.done;

    assert.strictEqual(fake.statusCode, 200);
    assert.strictEqual(seen, true);

    await health.closeHttpServer();
  });
});

describe('Testing Harness (cordcraft/testing)', () => {
  test('createTestClient + createMockCommandContext executes real commands end-to-end', async () => {
    const client = createTestClient();
    await client.database.connect();

    const echoCmd = defineCommand({
      name: 'echo',
      description: 'Echoes text',
      run: async (ctx) => {
        const msg = ctx.getString('text', true);
        await ctx.replySuccess('Echo', msg);
      },
    });
    client.commands.register(echoCmd);

    const { interaction, recorded } = createMockCommandContext(client, {
      commandName: 'echo',
      options: { strings: { text: 'Hello Luma!' } },
    });

    await client.commands.handleInteraction(interaction);

    assert.strictEqual(recorded.replies.length, 1);
    const embedJson = recorded.lastReply.embeds[0].toJSON();
    assert.strictEqual(embedJson.description, 'Hello Luma!');

    await client.database.disconnect();
  });

  test('createMockButtonContext and createMockModalContext capture interactions', async () => {
    const btn = createMockButtonContext(undefined, {
      customId: 'role:claim:123',
      params: { roleId: '123' },
    });
    await btn.ctx.replySuccess('Claimed', btn.ctx.params.roleId);
    assert.strictEqual(btn.recorded.replies.length, 1);

    const modal = createMockModalContext(undefined, {
      customId: 'feedback',
      fields: { comment: 'Great framework!' },
    });
    assert.strictEqual(modal.ctx.getText('comment'), 'Great framework!');
    await modal.ctx.reply('Thanks!');
    assert.strictEqual(modal.recorded.lastReply.content, 'Thanks!');
  });
});
