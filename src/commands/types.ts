import type {
  ApplicationCommandOptionData,
  PermissionResolvable,
} from 'discord.js';
import type { AutocompleteContext, CommandContext } from '../core/Context.js';

export interface SlashCommandDefinition {
  /** The name of the slash command (must be lowercase, 1-32 chars) */
  name: string;
  /** Description of what the command does (1-100 chars) */
  description: string;
  /** Optional category for organization / help menu */
  category?: string;
  /** Command options / arguments */
  options?: ApplicationCommandOptionData[];
  /** Cooldown in seconds per user */
  cooldown?: number;
  /** Whether the command can only be used in a guild */
  guildOnly?: boolean;
  /** Whether only bot owners can execute this command */
  ownerOnly?: boolean;
  /** Required permissions for the invoking user */
  userPermissions?: PermissionResolvable[];
  /** Required permissions for the bot in the guild/channel */
  botPermissions?: PermissionResolvable[];
  /** The main command execution handler */
  run: (ctx: CommandContext) => Promise<void> | void;
  /** Autocomplete handler for dynamic option suggestions */
  autocomplete?: (ctx: AutocompleteContext) => Promise<void> | void;
}

/**
 * Easily define a fully-typed slash command.
 *
 * @example
 * ```ts
 * export const PingCommand = defineCommand({
 *   name: 'ping',
 *   description: 'Check bot latency',
 *   run: async (ctx) => {
 *     await ctx.reply(`Pong! ${ctx.client.ws.ping}ms`);
 *   }
 * });
 * ```
 */
export function defineCommand(definition: SlashCommandDefinition): SlashCommandDefinition {
  return definition;
}
