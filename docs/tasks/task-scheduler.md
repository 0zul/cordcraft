# ⏰ Background Task & Cron Scheduler

CordCraft includes a native, lightweight **TaskScheduler** (`client.tasks`) that enables background cron jobs, recurring intervals, and delayed timeouts without needing heavy external scheduling packages.

---

## 🌟 Highlights

- **Standard 5-Field Cron Syntax**: Full support for `minute hour day-of-month month day-of-week` (e.g. `*/15 * * * *`, `0 0 * * *`, `0 9 * * 1-5`).
- **Human-Readable Intervals**: Accepts duration strings like `'15s'`, `'5m'`, `'2h'`, `'1d'` or raw milliseconds.
- **Task Lifecycle Management**: Pause, resume, cancel, or trigger immediate execution (`runNow`) on any task.
- **Error Isolation**: Failing tasks do not crash the scheduler or bot process. Unhandled errors are caught, logged, and isolated.
- **Graceful Lifecycle**: Automatically shuts down all background timers when `client.stop()` is invoked.

---

## 📅 Scheduling Cron Jobs

Schedule periodic tasks using standard cron expressions:

```typescript
// Run every midnight to clean expired records
client.tasks.scheduleCron(
  'cleanup-expired-codes',
  '0 0 * * *',
  async () => {
    client.logger.info('Running nightly database cleanup...');
    const now = new Date();
    await client.database.getRepository('verification_codes').delete({
      expiresAt: { $lt: now },
    });
  },
  {
    runOnInit: false, // Run once immediately on bot startup
  }
);
```

### Common Cron Expressions

| Expression | Description |
| :--- | :--- |
| `* * * * *` | Every minute |
| `*/5 * * * *` | Every 5 minutes |
| `*/15 * * * *` | Every 15 minutes |
| `0 * * * *` | Every hour at minute 0 |
| `0 0 * * *` | Every day at midnight |
| `0 9 * * 1-5` | Monday through Friday at 9:00 AM |
| `0 0 1 * *` | First day of every month at midnight |

---

## ⏱️ Scheduling Recurring Intervals

Run recurring tasks at fixed time intervals using intuitive duration strings:

```typescript
// Update bot presence every 5 minutes
client.tasks.scheduleInterval(
  'update-presence',
  '5m', // supports '15s', '1m', '2h', '1d', or ms number
  async () => {
    const totalGuilds = client.guilds.cache.size;
    const totalMembers = client.guilds.cache.reduce((acc, g) => acc + g.memberCount, 0);

    client.user?.setActivity(`over ${totalMembers} members in ${totalGuilds} servers!`, {
      type: 3, // WATCHING
    });
  },
  { runOnInit: true }
);
```

---

## ⏳ One-Time Delayed Tasks

Schedule one-time tasks to run after a specified duration:

```typescript
// Schedule a reminder after 10 minutes
client.tasks.scheduleTimeout('reminder-1234', '10m', async () => {
  const channel = await client.channels.fetch('CHANNEL_ID');
  if (channel?.isTextBased()) {
    await channel.send('⏰ Reminder: Check the deployment status!');
  }
});
```

---

## 🎛️ Managing Active Tasks

Retrieve status and control tasks programmatically:

```typescript
// List all registered tasks
const tasks = client.tasks.list();
for (const task of tasks) {
  console.log(`Task: ${task.id} (${task.type}) - Running: ${task.running}`);
}

// Inspect a specific task
const task = client.tasks.get('cleanup-expired-codes');
if (task) {
  console.log(`Last run: ${task.lastRun}, Total runs: ${task.runCount}`);
}

// Manually trigger an immediate execution
await client.tasks.runNow('cleanup-expired-codes');

// Pause a task temporarily
client.tasks.pause('cleanup-expired-codes');

// Resume a paused task
client.tasks.resume('cleanup-expired-codes');

// Cancel and remove a task permanently
client.tasks.cancel('cleanup-expired-codes');
```
