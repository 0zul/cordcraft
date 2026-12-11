# 🧪 Bot Testing Harness (`cordcraft/testing`)

CordCraft ships a lightweight testing kit under `cordcraft/testing` (also re-exported from `cordcraft`) so you can unit-test commands, guards, interactive prompts, buttons, and modals without connecting to Discord.

---

## 🚀 Testing a Slash Command

```typescript
import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import { createTestClient, createMockCommandContext } from 'cordcraft/testing';
import { PingCommand } from '../src/commands/ping.js';

describe('PingCommand', () => {
  test('replies with Pong embed', async () => {
    const client = createTestClient();
    await client.database.connect();
    client.commands.register(PingCommand);

    const { interaction, recorded } = createMockCommandContext(client, {
      commandName: 'ping',
      user: { id: '123', username: 'Alice' },
    });

    await client.commands.handleInteraction(interaction);

    assert.strictEqual(recorded.replies.length, 1);
    assert.ok(recorded.lastReply.embeds[0].toJSON().title.includes('Pong'));

    await client.database.disconnect();
  });
});
```

---

## 🎛️ Simulating `ctx.confirm()` and `ctx.askModal()`

```typescript
// Simulate a user clicking Confirm
const { ctx } = createMockCommandContext(client, {
  simulateConfirm: 'confirm', // 'confirm' | 'cancel' | 'timeout'
});
const confirmed = await ctx.confirm('Delete server data?'); // -> true

// Simulate a user submitting a modal
const { ctx: modalCmdCtx } = createMockCommandContext(client, {
  simulateModalFields: { reason: 'Spamming links' },
});
const modal = await modalCmdCtx.askModal({
  title: 'Ban Reason',
  fields: [{ customId: 'reason', label: 'Reason' }],
});
console.log(modal?.getText('reason')); // 'Spamming links'
```

---

## 🧩 Mocking Buttons & Modals

```typescript
import { createMockButtonContext, createMockModalContext } from 'cordcraft/testing';

const btn = createMockButtonContext(client, {
  customId: 'role:claim:456',
  params: { roleId: '456' },
});
await ClaimRoleButton.run(btn.ctx);

const modal = createMockModalContext(client, {
  customId: 'feedback',
  fields: { comment: 'Love this bot!' },
});
await FeedbackModal.run(modal.ctx);
```
