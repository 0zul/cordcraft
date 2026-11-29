import { ChannelType, type PermissionResolvable } from 'discord.js';
import type { GuardFn, GuardObject } from './types.js';

/**
 * Helper to define a strongly-typed guard with an optional display name.
 */
export function defineGuard<TContext = any>(
  run: GuardFn<TContext>,
  name?: string,
): GuardObject<TContext> {
  return {
    name: name ?? (run.name || 'CustomGuard'),
    run,
  };
}

export type DynamicIdResolvable =
  | string
  | string[]
  | ((ctx: any) => Promise<string | string[] | null | undefined> | string | string[] | null | undefined)
  | { store: string; key?: string | ((ctx: any) => string) };

/**
 * Resolves static IDs, dynamic functions (database queries), or KeyValueStore configurations into an array of IDs.
 */
async function resolveIds(resolvable: DynamicIdResolvable, ctx: any): Promise<string[]> {
  if (typeof resolvable === 'function') {
    const res = await resolvable(ctx);
    if (!res) return [];
    return Array.isArray(res) ? res.map(String) : [String(res)];
  }

  if (typeof resolvable === 'object' && !Array.isArray(resolvable)) {
    const storeName = resolvable.store;
    const key =
      typeof resolvable.key === 'function'
        ? resolvable.key(ctx)
        : (resolvable.key ?? ctx.guildId ?? ctx.guild?.id ?? 'global');

    if (ctx.client?.database) {
      const store = ctx.client.database.getKeyValueStore(storeName);
      const val = await store.get(key);
      if (!val) return [];
      if (Array.isArray(val)) return val.map(String);
      if (typeof val === 'string') return [val];
      if (typeof val === 'object') {
        const arr = Object.values(val).find(Array.isArray);
        if (arr) return (arr as any[]).map(String);
      }
    }
    return [];
  }

  return Array.isArray(resolvable) ? resolvable.map(String) : [String(resolvable)];
}

// ==========================================
// 1. Channel & Context Guards
// ==========================================

/**
 * Ensures the interaction was executed within a server/guild.
 */
export const GuildOnly = defineGuard(async (ctx: any) => {
  const inGuild = typeof ctx.interaction?.inGuild === 'function' ? ctx.interaction.inGuild() : Boolean(ctx.guildId);
  if (!inGuild) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Server Only',
        'This command can only be used inside a server.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'GuildOnly');

/**
 * Ensures the interaction was executed in Direct Messages (DMs).
 */
export const DmOnly = defineGuard(async (ctx: any) => {
  const inGuild = typeof ctx.interaction?.inGuild === 'function' ? ctx.interaction.inGuild() : Boolean(ctx.guildId);
  if (inGuild) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Direct Message Only',
        'This command can only be used in Direct Messages (DMs).',
        true,
      );
    }
    return false;
  }
  return true;
}, 'DmOnly');

/**
 * Restricts command execution to NSFW / Age-Restricted channels.
 */
export const NsfwOnly = defineGuard(async (ctx: any) => {
  const channel = ctx.channel;
  if (!channel || !channel.nsfw) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'NSFW Channel Required',
        'This command can only be used in Age-Restricted (NSFW) channels.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'NsfwOnly');

/**
 * Restricts command execution to specific Discord channel types (e.g. GuildText, GuildVoice, AnnouncementThread, etc.).
 */
export function ChannelTypeOnly(types: ChannelType | ChannelType[]) {
  const allowedTypes = Array.isArray(types) ? types : [types];

  return defineGuard(async (ctx: any) => {
    const channelType = ctx.channel?.type;
    if (channelType === undefined || !allowedTypes.includes(channelType)) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Invalid Channel Type',
          'This command cannot be used in this type of channel.',
          true,
        );
      }
      return false;
    }
    return true;
  }, `ChannelTypeOnly(${allowedTypes.join(',')})`);
}

/**
 * Allows command execution only in specific whitelisted channel IDs.
 * Accepts static IDs, an async database resolver function, or a KeyValueStore configuration.
 *
 * @param channelIds Static ID(s), resolver function `async (ctx) => string[]`, or `{ store: string, key?: string }`
 * @param options.allowIfUnset If true (default), allows all channels when no restrictions are returned from DB
 */
export function AllowedChannels(
  channelIds: DynamicIdResolvable,
  options?: { allowIfUnset?: boolean },
) {
  const allowIfUnset = options?.allowIfUnset ?? true;

  return defineGuard(async (ctx: any) => {
    const resolved = await resolveIds(channelIds, ctx);
    if (resolved.length === 0) {
      return allowIfUnset;
    }

    const channelId = ctx.channelId ?? ctx.channel?.id;
    const allowed = new Set(resolved);

    if (!channelId || !allowed.has(channelId)) {
      if (typeof ctx.replyError === 'function') {
        const mentions = Array.from(allowed)
          .map((id) => `<#${id}>`)
          .join(', ');
        await ctx.replyError(
          'Channel Restricted',
          `This command can only be used in: ${mentions}`,
          true,
        );
      }
      return false;
    }
    return true;
  }, 'AllowedChannels');
}

/**
 * Disallows command execution in specific blacklisted channel IDs.
 * Accepts static IDs, an async database resolver function, or a KeyValueStore configuration.
 */
export function DisallowedChannels(channelIds: DynamicIdResolvable) {
  return defineGuard(async (ctx: any) => {
    const resolved = await resolveIds(channelIds, ctx);
    if (resolved.length === 0) return true;

    const channelId = ctx.channelId ?? ctx.channel?.id;
    const blocked = new Set(resolved);

    if (channelId && blocked.has(channelId)) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Channel Disabled',
          'This command has been disabled in this channel.',
          true,
        );
      }
      return false;
    }
    return true;
  }, 'DisallowedChannels');
}

// ==========================================
// 2. Permission & Hierarchy Guards
// ==========================================

/**
 * Restricts command execution exclusively to bot owners / superusers.
 */
export const OwnerOnly = defineGuard(async (ctx: any) => {
  const userId = ctx.userId ?? ctx.user?.id;
  const isOwner = ctx.client?.isOwner?.(userId);
  if (!isOwner) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Permission Denied',
        'This command is restricted to bot owners.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'OwnerOnly');

/**
 * Ensures the invoking member has specific Discord permissions.
 */
export function RequireUserPermissions(permissions: PermissionResolvable[]) {
  return defineGuard(async (ctx: any) => {
    const member = ctx.member;
    if (!member || !('permissions' in member)) return true;

    const missing = member.permissions.missing(permissions);
    if (missing.length > 0) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Missing Permissions',
          `You require the following permission(s): \`${missing.join(', ')}\``,
          true,
        );
      }
      return false;
    }
    return true;
  }, `RequireUserPermissions(${permissions.join(',')})`);
}

/**
 * Ensures the bot itself has the necessary permissions in the guild/channel.
 */
export function RequireBotPermissions(permissions: PermissionResolvable[]) {
  return defineGuard(async (ctx: any) => {
    const botMember = ctx.guild?.members?.me;
    if (!botMember) return true;

    const missing = botMember.permissions.missing(permissions);
    if (missing.length > 0) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Bot Missing Permissions',
          `I need the following permission(s) to execute this: \`${missing.join(', ')}\``,
          true,
        );
      }
      return false;
    }
    return true;
  }, `RequireBotPermissions(${permissions.join(',')})`);
}

/**
 * Restricts command execution to members who possess specific Discord roles.
 * Accepts static role IDs, an async database resolver function, or a KeyValueStore configuration.
 *
 * @param roleIds Static role ID(s), resolver function `async (ctx) => string[]`, or `{ store: string, key?: string }`
 * @param mode 'any' (user must have at least one) | 'all' (user must have all)
 */
export function HasRoles(
  roleIds: DynamicIdResolvable,
  mode: 'any' | 'all' = 'any',
) {
  return defineGuard(async (ctx: any) => {
    const required = await resolveIds(roleIds, ctx);
    if (required.length === 0) return true;

    const memberRoles = ctx.member?.roles;
    if (!memberRoles) return false;

    const hasRole = (id: string) =>
      'cache' in memberRoles ? memberRoles.cache.has(id) : memberRoles.includes?.(id);

    const allowed = mode === 'any' ? required.some(hasRole) : required.every(hasRole);

    if (!allowed) {
      if (typeof ctx.replyError === 'function') {
        const roleMentions = required.map((id) => `<@&${id}>`).join(', ');
        await ctx.replyError(
          'Missing Required Role',
          `You require the following role(s) to use this: ${roleMentions}`,
          true,
        );
      }
      return false;
    }
    return true;
  }, 'HasRoles');
}

/**
 * Moderation Hierarchy Guard.
 * Ensures the invoking moderator has a strictly higher role than the target member,
 * and the bot's highest role is also higher than the target.
 */
export function HigherRoleThanTarget(optionName = 'user') {
  return defineGuard(async (ctx: any) => {
    const moderator = ctx.member;
    const targetMember =
      ctx.targetMember ??
      (typeof ctx.getMember === 'function'
        ? ctx.getMember(optionName, false) ?? ctx.getMember('target', false)
        : null);

    if (!moderator || !targetMember) return true;

    // Check if moderator is server owner
    if (ctx.guild?.ownerId === moderator.id) return true;

    const modRolePos = moderator.roles?.highest?.position ?? 0;
    const targetRolePos = targetMember.roles?.highest?.position ?? 0;

    if (modRolePos <= targetRolePos) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Hierarchy Error',
          'You cannot moderate someone with equal or higher roles than you.',
          true,
        );
      }
      return false;
    }

    const botMember = ctx.guild?.members?.me;
    const botRolePos = botMember?.roles?.highest?.position ?? 0;
    if (botRolePos <= targetRolePos) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Bot Hierarchy Error',
          'I cannot moderate this member because their role is equal to or higher than my highest role.',
          true,
        );
      }
      return false;
    }

    return true;
  }, 'HigherRoleThanTarget');
}

// ==========================================
// 3. User & Target Validation Guards
// ==========================================

/**
 * Prevents targeting bots for commands like moderation, rob, marry, level rewards, etc.
 */
export function BotNotTarget(optionName = 'user') {
  return defineGuard(async (ctx: any) => {
    const targetUser =
      ctx.targetUser ??
      (typeof ctx.getUser === 'function'
        ? ctx.getUser(optionName, false) ?? ctx.getUser('target', false)
        : null);

    if (targetUser && targetUser.bot) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Invalid Target',
          'You cannot perform this action on bot accounts.',
          true,
        );
      }
      return false;
    }
    return true;
  }, 'BotNotTarget');
}

/**
 * Prevents the invoking user from targeting themselves.
 */
export function SelfNotTarget(optionName = 'user') {
  return defineGuard(async (ctx: any) => {
    const invokingId = ctx.userId ?? ctx.user?.id;
    const targetUser =
      ctx.targetUser ??
      (typeof ctx.getUser === 'function'
        ? ctx.getUser(optionName, false) ?? ctx.getUser('target', false)
        : null);

    if (targetUser && targetUser.id === invokingId) {
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Invalid Target',
          'You cannot perform this action on yourself.',
          true,
        );
      }
      return false;
    }
    return true;
  }, 'SelfNotTarget');
}

/**
 * Anti-raid & anti-alt guard.
 * Requires the invoking user's Discord account to be at least X seconds old.
 */
export function AccountAge(minAgeSeconds: number) {
  const minAgeMs = minAgeSeconds * 1000;

  return defineGuard(async (ctx: any) => {
    const createdAt = ctx.user?.createdTimestamp;
    if (!createdAt) return true;

    const ageMs = Date.now() - createdAt;
    if (ageMs < minAgeMs) {
      const remainingSec = Math.ceil((minAgeMs - ageMs) / 1000);
      const remainingHours = (remainingSec / 3600).toFixed(1);
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Account Too New',
          `Your Discord account must be older to use this. Please try again in **${remainingHours} hours**.`,
          true,
        );
      }
      return false;
    }
    return true;
  }, `AccountAge(${minAgeSeconds}s)`);
}

/**
 * Requires the member to have joined the server for at least X seconds.
 */
export function ServerMemberAge(minJoinSeconds: number) {
  const minJoinMs = minJoinSeconds * 1000;

  return defineGuard(async (ctx: any) => {
    const joinedAt = ctx.member?.joinedTimestamp;
    if (!joinedAt) return true;

    const ageMs = Date.now() - joinedAt;
    if (ageMs < minJoinMs) {
      const remainingSec = Math.ceil((minJoinMs - ageMs) / 1000);
      const remainingHours = (remainingSec / 3600).toFixed(1);
      if (typeof ctx.replyError === 'function') {
        await ctx.replyError(
          'Membership Too New',
          `You must be a member of this server longer to use this command. Please try again in **${remainingHours} hours**.`,
          true,
        );
      }
      return false;
    }
    return true;
  }, `ServerMemberAge(${minJoinSeconds}s)`);
}

// ==========================================
// 4. Voice & Music Player Guards
// ==========================================

/**
 * Ensures the invoking user is currently connected to a voice channel.
 */
export const InVoiceChannel = defineGuard(async (ctx: any) => {
  const voiceChannel = ctx.member?.voice?.channelId;
  if (!voiceChannel) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Voice Channel Required',
        'You must be connected to a voice channel to use this command.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'InVoiceChannel');

/**
 * Ensures the bot itself is currently connected to a voice channel in this guild.
 */
export const BotInVoiceChannel = defineGuard(async (ctx: any) => {
  const botVoice = ctx.guild?.members?.me?.voice?.channelId;
  if (!botVoice) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Bot Not in Voice',
        'I am not currently connected to any voice channel in this server.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'BotInVoiceChannel');

/**
 * Ensures the invoking member is in the exact same voice channel as the bot.
 */
export const SameVoiceChannel = defineGuard(async (ctx: any) => {
  const memberVoice = ctx.member?.voice?.channelId;
  const botVoice = ctx.guild?.members?.me?.voice?.channelId;

  if (!memberVoice) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Voice Channel Required',
        'You must be connected to a voice channel to use this command.',
        true,
      );
    }
    return false;
  }

  if (botVoice && memberVoice !== botVoice) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Different Voice Channel',
        'You must be in the same voice channel as me to use this command.',
        true,
      );
    }
    return false;
  }

  return true;
}, 'SameVoiceChannel');

/**
 * Ensures that the guild's music player is actively playing a track.
 */
export const MusicPlaying = defineGuard(async (ctx: any) => {
  const guildId = ctx.guildId ?? ctx.guild?.id;
  const player = guildId && ctx.client?.music ? ctx.client.music.getPlayer(guildId) : null;

  if (!player || !player.playing) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Nothing Playing',
        'There is no music currently playing in this server.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'MusicPlaying');

/**
 * Ensures that the guild's music player is currently paused.
 */
export const MusicPaused = defineGuard(async (ctx: any) => {
  const guildId = ctx.guildId ?? ctx.guild?.id;
  const player = guildId && ctx.client?.music ? ctx.client.music.getPlayer(guildId) : null;

  if (!player || !player.paused) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Not Paused',
        'The music player is not currently paused.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'MusicPaused');

/**
 * Ensures that the guild's music queue is not empty.
 */
export const MusicQueueNotEmpty = defineGuard(async (ctx: any) => {
  const guildId = ctx.guildId ?? ctx.guild?.id;
  const player = guildId && ctx.client?.music ? ctx.client.music.getPlayer(guildId) : null;

  if (!player || player.queue.length === 0) {
    if (typeof ctx.replyError === 'function') {
      await ctx.replyError(
        'Queue Empty',
        'The music queue is currently empty.',
        true,
      );
    }
    return false;
  }
  return true;
}, 'MusicQueueNotEmpty');

// ==========================================
// 5. Rate Limiting & Cooldown Guards
// ==========================================

/**
 * Custom Rate-Limiting Guard.
 * Restricts executions per user/guild using an in-memory sliding window.
 */
export function RateLimit(options: {
  max: number;
  windowSec: number;
  key?: (ctx: any) => string;
  message?: string;
}) {
  const { max, windowSec, key, message } = options;
  const windowMs = windowSec * 1000;
  const history = new Map<string, number[]>();

  return defineGuard(async (ctx: any) => {
    const identifier = key ? key(ctx) : `${ctx.userId ?? ctx.user?.id ?? 'global'}`;
    const now = Date.now();

    let timestamps = history.get(identifier);
    if (!timestamps) {
      timestamps = [];
      history.set(identifier, timestamps);
    }

    const valid = timestamps.filter((t) => now - t < windowMs);
    history.set(identifier, valid);

    if (valid.length >= max) {
      const oldest = valid[0]!;
      const retryAfterSec = Math.ceil((windowMs - (now - oldest)) / 1000);
      if (typeof ctx.replyWarning === 'function') {
        await ctx.replyWarning(
          'Rate Limit Exceeded',
          message ??
            `You are doing that too fast. Please wait **${retryAfterSec}s** before trying again.`,
          true,
        );
      }
      return false;
    }

    valid.push(now);
    return true;
  }, `RateLimit(${max}/${windowSec}s)`);
}
