# ✨ PresenceManager (`client.presenceManager`)

CordCraft includes a typed `PresenceManager` bound to `client.presenceManager` that wraps `discord.js`'s `client.user.setPresence()` with:
- First-class helpers for every Discord activity type (`Playing`, `Listening`, `Watching`, `Competing`, `Streaming`, and `Custom` with an optional Unicode emoji prefix helper)
- Interval-based status rotation with built-in & custom template variables (`{guilds}`, `{users}`, `{channels}`, `{commands}`, `{ping}`)
- Optional persistence hooks so custom presence automatically restores across bot restarts, reconnects, and `shardResume` events

> **Why `client.presenceManager` instead of `client.presence`?**  
> `discord.js`'s `Client` already owns `this.presence` (`ClientPresence`), which `client.user.setPresence()` calls internally. Using `client.presenceManager` keeps `discord.js` internals 100% intact.

---

## 1. Quick Activity Helpers

All helpers are safe to call **before** or **after** `ready` — if called before login, the presence is queued and applied automatically as soon as the bot becomes ready.

```typescript
// ActivityType.Playing — "Playing CordCraft"
await client.presenceManager.playing('CordCraft');

// ActivityType.Listening — "Listening to lo-fi beats"
await client.presenceManager.listening('lo-fi beats', { status: 'idle' });

// ActivityType.Watching — "Watching {guilds} servers"
await client.presenceManager.watching('{guilds} servers');

// ActivityType.Competing — "Competing in Discord Hackathon"
await client.presenceManager.competing('Discord Hackathon');

// ActivityType.Streaming — "Streaming Live Coding" (Twitch or YouTube URL)
await client.presenceManager.streaming('Live Coding', 'https://twitch.tv/yourchannel');

// ActivityType.Custom — Custom status with optional Unicode emoji prefix helper
await client.presenceManager.custom('Guarding {guilds} servers', {
  emoji: '✨', // formats as "✨ Guarding 42 servers" (never duplicates if already prefixed)
  status: 'online',
});

// Update online status without clearing current activity
await client.presenceManager.setStatus('dnd');

// Set full custom presence payload
await client.presenceManager.set({
  status: 'online',
  afk: false,
  activities: [{ name: 'with TypeScript', type: ActivityType.Playing }],
});

// Clear activities, stop rotation, reset status to 'online', and clear persisted state
await client.presenceManager.clear();
```

### Helper Options (`ActivityHelperOptions`)

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `status` | `'online' \| 'idle' \| 'dnd' \| 'invisible'` | Current status or `'online'` | Bot online status. |
| `afk` | `boolean` | `false` | Whether the client is AFK. |
| `shardId` | `number \| number[]` | `undefined` | Target specific shard ID(s). |
| `persist` | `boolean` | `true` | Save via persistence adapter if configured. |
| `stopRotation` | `boolean` | `true` | Stop any running rotation when setting a static presence. |
| `emoji` *(Custom only)* | `string` | `undefined` | Unicode emoji prefix cleanly prepended to `state`. |
| `name` *(Custom only)* | `string` | `'Custom Status'` | Internal Discord activity name for `ActivityType.Custom`. |

---

## 2. Status Rotation & Template Variables

Cycle through multiple statuses on an interval with automatic template interpolation:

### Built-in Template Variables
| Placeholder | Value |
| :--- | :--- |
| `{guilds}` | Cached guild count (`client.guilds.cache.size`) |
| `{users}` | Total member count across cached guilds (falls back to `client.users.cache.size`) |
| `{channels}` | Cached channel count (`client.channels.cache.size`) |
| `{commands}` | Total registered application + prefix commands |
| `{ping}` | Rounded WebSocket ping in ms (`client.ws.ping`) |

### Starting & Stopping Rotation

```typescript
import { ActivityType } from 'cordcraft';

client.presenceManager.startRotation(
  [
    {
      status: 'online',
      activities: [
        {
          name: 'Custom Status',
          type: ActivityType.Custom,
          state: '✨ Watching {guilds} servers & {users} users',
        },
      ],
    },
    {
      status: 'online',
      activities: [{ name: '/help • {commands} commands', type: ActivityType.Listening }],
    },
    // Dynamic function entry evaluated on every tick
    async (c) => ({
      status: 'idle',
      activities: [{ name: `v{version} • {ping}ms`, type: ActivityType.Watching }],
    }),
  ],
  {
    intervalMs: 30_000, // Cycle every 30s (minimum 1000ms)
    shuffle: false,     // Set true for random order
    immediate: true,    // Apply first entry immediately when ready
    variables: {
      version: '1.2.0',
      // Sync or async functions are also supported:
      tickets: async () => 12,
    },
  },
);

// Check rotation status or stop it
console.log(client.presenceManager.isRotating); // true
client.presenceManager.stopRotation();
```

Rotation timers are automatically unreferenced (`.unref()`) and stopped during `client.stop()`.

---

## 3. Persistence & Auto-Restore on Reconnect / Shard Resume

Attach a `PresencePersistenceAdapter` (`save`, `load`, optional `clear`) so custom presences set via an admin command (e.g., `/dev presence`) automatically survive restarts and `shardResume` events.

### Example with CordCraft's `KeyValueStore`

```typescript
import { BotClient, type PresenceState } from 'cordcraft';

const client = new BotClient({
  database: { driver: 'sqlite', path: './bot.sqlite' },
});

const presenceKv = client.database.getKeyValueStore<PresenceState>('bot_presence');

client.presenceManager.setPersistence({
  save: (state) => presenceKv.set('active', state),
  load: () => presenceKv.get('active'),
  clear: async () => {
    await presenceKv.delete('active');
  },
});
```

### Lifecycle Behavior
- **On `ready`**:
  1. If a persistence adapter is configured and no explicit presence was queued yet, `PresenceManager` loads and applies the persisted presence.
  2. Otherwise, if constructor `rotation` entries were configured, starts rotation.
  3. Otherwise, applies any queued `initial` / pre-ready presence.
- **On `shardResume`** (enabled by default; disable with `restoreOnResume: false`):
  - Automatically re-applies the active (or persisted) presence to the resumed shard.
- **Manual restore**:
  - Call `await client.presenceManager.restore()` anytime to reload from persistence and re-apply.

---

## 4. Constructor Configuration

You can configure initial presence, rotation, custom variables, and persistence directly in `BotClient`:

```typescript
import { ActivityType, BotClient } from 'cordcraft';

const client = new BotClient({
  presenceManager: {
    initial: {
      status: 'online',
      activities: [{ name: 'Booting up...', type: ActivityType.Playing }],
    },
    rotation: {
      intervalMs: 45_000,
      entries: [
        { activities: [{ name: '{guilds} servers', type: ActivityType.Watching }] },
        { activities: [{ name: '/help', type: ActivityType.Listening }] },
      ],
    },
    variables: {
      env: process.env.NODE_ENV ?? 'development',
    },
    restoreOnResume: true,
  },
});
```
