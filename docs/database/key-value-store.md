# 🔑 Key-Value Store

For simple settings, user state caches, or guild configuration that don't need a formal relational table, CordCraft provides an isolated **Key-Value Store** abstraction with optional TTL support.

---

## 🛠️ Usage

```typescript
interface GuildConfig {
  prefix: string;
  welcomeChannelId: string;
  mutedRoleId?: string;
}

// Access the namespace store:
const settings = ctx.getKeyValueStore<GuildConfig>('guild_settings');

// 1. Set a value (with optional TTL in seconds)
await settings.set(ctx.guildId!, {
  prefix: '!',
  welcomeChannelId: '9876543210',
});

// 2. Set temporary value with 1-hour expiration (TTL) in another typed namespace
const wizardState = ctx.getKeyValueStore<{ step: number }>('onboarding_wizard');
await wizardState.set(ctx.user.id, { step: 2 }, 3600);

// 3. Get value
const config = await settings.get(ctx.guildId!);

// 4. Get with automatic fallback
const safeConfig = await settings.getOrDefault(ctx.guildId!, {
  prefix: '/',
  welcomeChannelId: '',
});

// 5. Check existence
const exists = await settings.has(ctx.guildId!);

// 6. Delete
await settings.delete(ctx.guildId!);

// 7. Get all items in namespace
const allConfigs = await settings.all();

// 8. Clear entire store namespace
await settings.clear();
```
