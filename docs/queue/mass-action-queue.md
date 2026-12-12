# 📬 Discord Mass-Action Queue

Discord strictly enforces rate limits on bulk REST API calls (such as adding roles to 1,000 members, sweeping inactive users, purging messages, or sending announcements). CordCraft provides `MassActionQueue` (`client.queue`) to execute high-volume actions safely with concurrency limits, automatic backoff, and progress feedback.

---

## 🌟 Highlights

- **Concurrency Control**: Limit simultaneous REST calls (`concurrency: 2`).
- **Inter-Task Spacing**: Enforce pacing delays (`delayBetweenTasksMs: 50`) to avoid token-bucket burst limits.
- **Auto-Retry & Backoff**: Automatically handles HTTP 429 rate limit `retry_after` headers and network timeouts with exponential backoff.
- **Real-Time Progress Tracking**: Emits `progress` events with `completed`, `total`, `percentage`, `item`, and `result`.
- **Queue Controls**: Pause, resume, clear, or await completion (`drain()`).

---

## 🚀 Mass Role Assignment Example

Assign a role to hundreds of users without getting rate-limited:

```typescript
import { defineCommand, MassActionQueue, CustomEmbed } from 'cordcraft';

export const GiveRoleAllCommand = defineCommand({
  name: 'giveroleall',
  description: 'Assign a role to all server members safely',
  userPermissions: ['ManageRoles'],
  run: async (ctx) => {
    const role = ctx.getRole('role');
    const members = await ctx.guild?.members.fetch();
    if (!members) return;

    await ctx.replyInfo('Starting Mass Role Assignment', `Queued ${members.size} members...`);

    const queue = new MassActionQueue({
      concurrency: 2,           // 2 concurrent REST requests
      delayBetweenTasksMs: 75,   // 75ms spacing between calls
      maxRetries: 3,
    });

    queue.on('progress', (progress) => {
      if (progress.completed % 50 === 0) {
        ctx.client.logger.info(`Assigned role: ${progress.completed}/${progress.total} (${progress.percentage}%)`);
      }
    });

    const memberList = Array.from(members.values()).filter((m) => !m.roles.cache.has(role.id));

    // Enqueue all tasks
    await queue.addAll(memberList, async (member) => {
      await member.roles.add(role.id, 'Mass role command');
    });

    await ctx.followUp({
      embeds: [CustomEmbed.success('Done!', `Assigned ${role.name} to ${memberList.length} members!`)],
    });
  },
});
```

---

## 🎛️ Queue Lifecycle API

```typescript
// Enqueue a single task
const result = await queue.add(item, async (it, index) => {
  return await processItem(it);
});

// Pause processing
queue.pause();

// Resume processing
queue.resume();

// Clear pending tasks
queue.clear();

// Await completion of all enqueued tasks
const allResults = await queue.drain();
```
