# 🎯 High-Level Event Diffing & Audit Log Matcher

Discord.js fires low-level events like `guildMemberUpdate` and `voiceStateUpdate`, forcing bot developers to write tedious before/after diffing logic. CordCraft provides the **EventDiffEngine** (`client.diffEngine`) and **AuditLogMatcher** (`client.auditLogs`) to eliminate boilerplate and identify who performed moderation actions.

---

## 🌟 Synthesized High-Level Events

CordCraft automatically listens to Discord gateway updates and synthesizes refined events:

| Event Name | Arguments | Description |
| :--- | :--- | :--- |
| `memberRoleAdd` | `(member, role)` | A role was assigned to a guild member |
| `memberRoleRemove` | `(member, role)` | A role was stripped from a guild member |
| `memberNicknameChange` | `(member, oldNick, newNick)` | Member changed their server nickname |
| `memberBoost` | `(member)` | Member boosted the Discord server |
| `memberUnboost` | `(member)` | Member stopped boosting the server |
| `voiceChannelJoin` | `(member, channel)` | Member joined a voice channel |
| `voiceChannelLeave` | `(member, channel)` | Member left a voice channel |
| `voiceChannelSwitch` | `(member, oldChan, newChan)` | Member moved from one voice channel to another |
| `voiceMute` / `voiceUnmute` | `(member, 'self' \| 'server')` | Member voice mute state changed |
| `voiceDeaf` / `voiceUndeaf` | `(member, 'self' \| 'server')` | Member voice deafen state changed |

---

## 🚀 Listening to High-Level Events

```typescript
import { defineEvent } from 'cordcraft';

// In your bot initialization or events module:
client.diffEngine.on('memberRoleAdd', (member, role) => {
  client.logger.info(`[Roles] ${member.user.tag} was given role "${role.name}"`);
});

client.diffEngine.on('voiceChannelSwitch', (member, oldChannel, newChannel) => {
  client.logger.info(`[Voice] ${member.user.tag} moved from #${oldChannel.name} to #${newChannel.name}`);
});

client.diffEngine.on('memberBoost', (member) => {
  const channel = member.guild.systemChannel;
  channel?.send(`🎉 Thank you <@${member.id}> for boosting the server!`);
});
```

---

## 🔍 Audit Log Matcher

When moderation actions occur (a member is kicked, banned, or a channel is deleted), Discord's audit log entry is written asynchronously, often 100–400ms after the event.

`AuditLogMatcher` handles the asynchronous delay and retries safely:

```typescript
import { AuditLogEvent } from 'discord.js';
import { defineEvent } from 'cordcraft';

export const GuildBanAddEvent = defineEvent('guildBanAdd', async (client, ban) => {
  // Find who banned the user with automatic retry & race-condition protection
  const entry = await client.auditLogs.findExecutor(
    ban.guild,
    AuditLogEvent.MemberBanAdd,
    ban.user.id
  );

  const moderator = entry?.executor;
  const reason = entry?.reason ?? 'No reason provided';

  client.logger.warn(
    `[Ban] ${ban.user.tag} was banned by ${moderator?.tag ?? 'Unknown'} (Reason: ${reason})`
  );
});
```
