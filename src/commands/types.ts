import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  type ApplicationCommandOptionData,
  type ApplicationCommandSubCommandData,
  type ApplicationCommandSubGroupData,
  type PermissionResolvable,
} from 'discord.js';
import type {
  AutocompleteContext,
  CommandContext,
  MessageCommandContext,
  PrefixCommandContext,
  UserCommandContext,
} from '../core/Context.js';
import type { Guard } from '../guards/types.js';

export interface SubcommandDefinition {
  /** Description of what this subcommand does */
  description: string;
  /** Arguments / options for this subcommand */
  options?: Exclude<
    ApplicationCommandOptionData,
    ApplicationCommandSubCommandData | ApplicationCommandSubGroupData
  >[];
  /** Specific guards / preconditions for this subcommand */
  guards?: Guard<CommandContext>[];
  /** Subcommand execution handler */
  run: (ctx: CommandContext) => Promise<void> | void;
  /** Autocomplete handler for dynamic option suggestions */
  autocomplete?: (ctx: AutocompleteContext) => Promise<void> | void;
}

export interface SubcommandGroupDefinition {
  /** Description of this subcommand group */
  description: string;
  /** Subcommands contained within this group */
  subcommands: Record<string, SubcommandDefinition>;
}

export interface SlashCommandDefinition {
  type?: ApplicationCommandType.ChatInput;
  /** The name of the slash command (must be lowercase, 1-32 chars) */
  name: string;
  /** Description of what the command does (1-100 chars) */
  description: string;
  /** Optional category for organization / help menu */
  category?: string;
  /** Command options / arguments */
  options?: ApplicationCommandOptionData[];
  /** Subcommands mapped by name */
  subcommands?: Record<string, SubcommandDefinition>;
  /** Subcommand groups mapped by name */
  groups?: Record<string, SubcommandGroupDefinition>;
  /** Cooldown in seconds per user */
  cooldown?: number;
  /** Whether the command can only be used in a guild */
  guildOnly?: boolean;
  /** Whether only bot owners can execute this command */
  ownerOnly?: boolean;
  /**
   * Deploy this command exclusively to these guild IDs (excluded from global deployment).
   */
  guildIds?: string[];
  /**
   * Marks this command as a developer-guild-only command.
   * Automatically deploys only to the configured dev `guildId` and is excluded from global deploys.
   */
  devOnly?: boolean;
  /**
   * Explicit deployment scope ('global' | 'guild').
   * When 'guild' is set without `guildIds`, uses the configured dev `guildId`.
   */
  scope?: 'global' | 'guild';
  /**
   * Allow executing this command in Direct Messages when `devOnly` or `guildIds` is set.
   * Defaults to `true` when `devOnly: true` (unless `guildOnly: true`), and `false` for `guildIds`-only commands.
   */
  allowDm?: boolean;
  /** Required permissions for the invoking user */
  userPermissions?: PermissionResolvable[];
  /** Required permissions for the bot in the guild/channel */
  botPermissions?: PermissionResolvable[];
  /** Precondition guards and middlewares for this command */
  guards?: Guard<CommandContext>[];
  /** The main command execution handler (optional if subcommands or groups are defined) */
  run?: (ctx: CommandContext) => Promise<void> | void;
  /** Autocomplete handler for dynamic option suggestions */
  autocomplete?: (ctx: AutocompleteContext) => Promise<void> | void;
}

export interface UserCommandDefinition {
  type: ApplicationCommandType.User;
  /** The name of the context menu command as displayed in the right-click User menu */
  name: string;
  /** Optional category */
  category?: string;
  /** Cooldown in seconds per user */
  cooldown?: number;
  /** Whether the command can only be used in a guild */
  guildOnly?: boolean;
  /** Whether only bot owners can execute this command */
  ownerOnly?: boolean;
  /**
   * Deploy this command exclusively to these guild IDs (excluded from global deployment).
   */
  guildIds?: string[];
  /**
   * Marks this command as a developer-guild-only command.
   * Automatically deploys only to the configured dev `guildId` and is excluded from global deploys.
   */
  devOnly?: boolean;
  /**
   * Explicit deployment scope ('global' | 'guild').
   * When 'guild' is set without `guildIds`, uses the configured dev `guildId`.
   */
  scope?: 'global' | 'guild';
  /**
   * Allow executing this command in Direct Messages when `devOnly` or `guildIds` is set.
   * Defaults to `true` when `devOnly: true` (unless `guildOnly: true`), and `false` for `guildIds`-only commands.
   */
  allowDm?: boolean;
  /** Required permissions for the invoking user */
  userPermissions?: PermissionResolvable[];
  /** Required permissions for the bot in the guild/channel */
  botPermissions?: PermissionResolvable[];
  /** Precondition guards and middlewares for this user command */
  guards?: Guard<UserCommandContext>[];
  /** The main context menu execution handler */
  run: (ctx: UserCommandContext) => Promise<void> | void;
}

export interface MessageCommandDefinition {
  type: ApplicationCommandType.Message;
  /** The name of the context menu command as displayed in the right-click Message Apps menu */
  name: string;
  /** Optional category */
  category?: string;
  /** Cooldown in seconds per user */
  cooldown?: number;
  /** Whether the command can only be used in a guild */
  guildOnly?: boolean;
  /** Whether only bot owners can execute this command */
  ownerOnly?: boolean;
  /**
   * Deploy this command exclusively to these guild IDs (excluded from global deployment).
   */
  guildIds?: string[];
  /**
   * Marks this command as a developer-guild-only command.
   * Automatically deploys only to the configured dev `guildId` and is excluded from global deploys.
   */
  devOnly?: boolean;
  /**
   * Explicit deployment scope ('global' | 'guild').
   * When 'guild' is set without `guildIds`, uses the configured dev `guildId`.
   */
  scope?: 'global' | 'guild';
  /**
   * Allow executing this command in Direct Messages when `devOnly` or `guildIds` is set.
   * Defaults to `true` when `devOnly: true` (unless `guildOnly: true`), and `false` for `guildIds`-only commands.
   */
  allowDm?: boolean;
  /** Required permissions for the invoking user */
  userPermissions?: PermissionResolvable[];
  /** Required permissions for the bot in the guild/channel */
  botPermissions?: PermissionResolvable[];
  /** Precondition guards and middlewares for this message command */
  guards?: Guard<MessageCommandContext>[];
  /** The main context menu execution handler */
  run: (ctx: MessageCommandContext) => Promise<void> | void;
}

export interface PrefixCommandDefinition {
  type: 'prefix';
  /** Command name (lowercased automatically) */
  name: string;
  /** Alternative command names / shortcuts (e.g. ['p', 'latency']) */
  aliases?: string[];
  /** Description of what the command does */
  description?: string;
  /** Optional usage hint (e.g. '<@user> [reason]') */
  usage?: string;
  /** Optional category */
  category?: string;
  /** Cooldown in seconds per user */
  cooldown?: number;
  /** Whether the command can only be used in a guild */
  guildOnly?: boolean;
  /** Whether only bot owners can execute this command */
  ownerOnly?: boolean;
  /**
   * Restrict runtime execution to these guild IDs (silently ignored in other guilds).
   */
  guildIds?: string[];
  /**
   * Restrict runtime execution to the configured dev guild (`config.bot.guildId` / `DEV_GUILD_ID` / `DISCORD_GUILD_ID`)
   * and optionally bot DMs (`allowDm`, default `true`). Silently ignored in public guilds even for bot owners.
   */
  devOnly?: boolean;
  /**
   * Allow executing this prefix command in Direct Messages when `devOnly` or `guildIds` is set.
   * Defaults to `true` when `devOnly: true` (unless `guildOnly: true`), and `false` for `guildIds`-only commands.
   */
  allowDm?: boolean;
  /** Required permissions for the invoking user */
  userPermissions?: PermissionResolvable[];
  /** Required permissions for the bot in the guild/channel */
  botPermissions?: PermissionResolvable[];
  /** Precondition guards and middlewares for this prefix command */
  guards?: Guard<PrefixCommandContext>[];
  /** Execution handler */
  run: (ctx: PrefixCommandContext) => Promise<void> | void;
}

export type ContextMenuCommandDefinition = UserCommandDefinition | MessageCommandDefinition;
export type ApplicationCommandDefinition = SlashCommandDefinition | UserCommandDefinition | MessageCommandDefinition;
export type AnyCommandDefinition = ApplicationCommandDefinition | PrefixCommandDefinition;

/**
 * Define a typed prefix-based (message) command with optional aliases, cooldowns, permissions, and guards.
 */
export function definePrefixCommand(
  definition: Omit<PrefixCommandDefinition, 'type'>,
): PrefixCommandDefinition {
  return {
    type: 'prefix',
    ...definition,
    name: definition.name.toLowerCase(),
    aliases: definition.aliases?.map((a) => a.toLowerCase()),
  };
}

/**
 * Easily define a fully-typed slash command with optional subcommands and groups.
 */
export function defineCommand(definition: SlashCommandDefinition): SlashCommandDefinition {
  const options: ApplicationCommandOptionData[] = [...(definition.options ?? [])];

  // Auto-compile subcommands into Discord ApplicationCommandOptionData
  if (definition.subcommands) {
    for (const [subName, subDef] of Object.entries(definition.subcommands)) {
      options.push({
        type: ApplicationCommandOptionType.Subcommand,
        name: subName,
        description: subDef.description,
        options: subDef.options as any,
      });
    }
  }

  // Auto-compile subcommand groups
  if (definition.groups) {
    for (const [groupName, groupDef] of Object.entries(definition.groups)) {
      const groupSubOptions: ApplicationCommandSubCommandData[] = [];
      for (const [subName, subDef] of Object.entries(groupDef.subcommands)) {
        groupSubOptions.push({
          type: ApplicationCommandOptionType.Subcommand,
          name: subName,
          description: subDef.description,
          options: subDef.options as any,
        });
      }
      options.push({
        type: ApplicationCommandOptionType.SubcommandGroup,
        name: groupName,
        description: groupDef.description,
        options: groupSubOptions,
      });
    }
  }

  // Wrap run handler to automatically dispatch to subcommands or groups if configured
  const originalRun = definition.run;
  const dispatchRun = async (ctx: CommandContext) => {
    const subGroup = ctx.subcommandGroup;
    const subName = ctx.subcommand;

    if (subGroup && definition.groups?.[subGroup]?.subcommands?.[subName ?? '']) {
      const handler = definition.groups[subGroup]!.subcommands[subName!]!;
      if (handler.guards && handler.guards.length > 0) {
        const guardResult = await ctx.client.guards.execute(ctx, handler.guards);
        if (!guardResult.allowed) return;
      }
      await handler.run(ctx);
      return;
    }

    if (subName && definition.subcommands?.[subName]) {
      const handler = definition.subcommands[subName]!;
      if (handler.guards && handler.guards.length > 0) {
        const guardResult = await ctx.client.guards.execute(ctx, handler.guards);
        if (!guardResult.allowed) return;
      }
      await handler.run(ctx);
      return;
    }

    if (originalRun) {
      await originalRun(ctx);
      return;
    }

    await ctx.replyError(
      'Unknown Subcommand',
      `No execution handler found for subcommand \`${subName ?? 'none'}\`.`,
    );
  };

  // Wrap autocomplete handler to automatically dispatch to subcommands or groups if configured
  const originalAutocomplete = definition.autocomplete;
  const dispatchAutocomplete = async (ctx: AutocompleteContext) => {
    const subGroup = ctx.interaction.options.getSubcommandGroup(false);
    const subName = ctx.interaction.options.getSubcommand(false);

    if (subGroup && definition.groups?.[subGroup]?.subcommands?.[subName ?? '']?.autocomplete) {
      await definition.groups[subGroup]!.subcommands[subName!]!.autocomplete!(ctx);
      return;
    }

    if (subName && definition.subcommands?.[subName]?.autocomplete) {
      await definition.subcommands[subName]!.autocomplete!(ctx);
      return;
    }

    if (originalAutocomplete) {
      await originalAutocomplete(ctx);
    }
  };

  return {
    ...definition,
    type: ApplicationCommandType.ChatInput,
    options,
    run: dispatchRun,
    autocomplete: dispatchAutocomplete,
  };
}

/**
 * Define a User Context Menu command (right-click user -> Apps -> <Command Name>).
 *
 * @example
 * ```ts
 * export const UserInfo = defineUserCommand({
 *   name: 'View Profile',
 *   run: async (ctx) => {
 *     await ctx.reply(`Target user is ${ctx.targetUser.tag}`);
 *   }
 * });
 * ```
 */
export function defineUserCommand(
  definition: Omit<UserCommandDefinition, 'type'>,
): UserCommandDefinition {
  return {
    ...definition,
    type: ApplicationCommandType.User,
  };
}

/**
 * Define a Message Context Menu command (right-click message -> Apps -> <Command Name>).
 *
 * @example
 * ```ts
 * export const ReportMessage = defineMessageCommand({
 *   name: 'Report Message',
 *   run: async (ctx) => {
 *     await ctx.replySuccess('Reported', `Message from ${ctx.targetMessage.author.tag} reported.`);
 *   }
 * });
 * ```
 */
export function defineMessageCommand(
  definition: Omit<MessageCommandDefinition, 'type'>,
): MessageCommandDefinition {
  return {
    ...definition,
    type: ApplicationCommandType.Message,
  };
}
