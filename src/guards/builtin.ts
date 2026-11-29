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

/**
 * Ensures the invoking user is currently in a voice channel.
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
 * Restricts command execution to NSFW channels.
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
 * Restricts command execution to members who have specific Discord roles.
 *
 * @param roleIds Single role ID or array of role IDs
 * @param mode 'any' (user must have at least one) | 'all' (user must have all)
 */
export function HasRoles(roleIds: string | string[], mode: 'any' | 'all' = 'any') {
  const required = Array.isArray(roleIds) ? roleIds : [roleIds];

  return defineGuard(async (ctx: any) => {
    const memberRoles = ctx.member?.roles;
    if (!memberRoles) return false;

    const hasRole = (id: string) =>
      'cache' in memberRoles ? memberRoles.cache.has(id) : memberRoles.includes?.(id);

    const allowed =
      mode === 'any' ? required.some(hasRole) : required.every(hasRole);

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
  }, `HasRoles(${required.join(',')})`);
}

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
    const identifier = key
      ? key(ctx)
      : `${ctx.userId ?? ctx.user?.id ?? 'global'}`;
    const now = Date.now();

    let timestamps = history.get(identifier);
    if (!timestamps) {
      timestamps = [];
      history.set(identifier, timestamps);
    }

    // Filter out expired timestamps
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
