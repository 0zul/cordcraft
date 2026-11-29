import {
  Collection,
  REST,
  Routes,
  type ChatInputCommandInteraction,
  type AutocompleteInteraction,
  type ApplicationCommandDataResolvable,
  type ApplicationCommandOptionData,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import { AutocompleteContext, CommandContext } from '../core/Context.js';
import type { SlashCommandDefinition } from './types.js';

export type DuplicatePolicy = 'warn' | 'ignore' | 'replace' | 'throw';

export interface RegisterOptions {
  /** How to handle registering a command with a name that is already registered. Default: 'warn' */
  duplicatePolicy?: DuplicatePolicy;
}

export interface DeployOptions {
  /** If true, forces deployment to Discord API even if commands are identical. Default: false */
  force?: boolean;
}

export interface DeployResult {
  deployed: boolean;
  totalCommands: number;
  newCount: number;
  updatedCount: number;
  deletedCount: number;
  scope: 'global' | 'guild';
}

function areOptionsEqual(
  localOpts?: ApplicationCommandOptionData[],
  remoteOpts?: any[],
): boolean {
  const local = localOpts ?? [];
  const remote = remoteOpts ?? [];

  if (local.length !== remote.length) return false;

  const sortedLocal = [...local].sort((a, b) => a.name.localeCompare(b.name));
  const sortedRemote = [...remote].sort((a, b) => a.name.localeCompare(b.name));

  for (let i = 0; i < sortedLocal.length; i++) {
    const l = sortedLocal[i]!;
    const r = sortedRemote[i]!;

    if (l.name !== r.name) return false;
    if (l.description !== r.description) return false;
    if (l.type !== r.type) return false;
    const lRequired = 'required' in l ? Boolean((l as any).required) : false;
    const rRequired = 'required' in r ? Boolean(r.required) : false;
    if (lRequired !== rRequired) return false;

    // Check nested options (subcommands or subcommand groups)
    if ('options' in l || 'options' in r) {
      const nestedL = (l as any).options;
      const nestedR = (r as any).options;
      if (!areOptionsEqual(nestedL, nestedR)) return false;
    }

    // Check choices
    if ('choices' in l || 'choices' in r) {
      const choicesL = (l as any).choices ?? [];
      const choicesR = (r as any).choices ?? [];
      if (choicesL.length !== choicesR.length) return false;
      for (let j = 0; j < choicesL.length; j++) {
        if (
          choicesL[j].name !== choicesR[j].name ||
          choicesL[j].value !== choicesR[j].value
        ) {
          return false;
        }
      }
    }
  }

  return true;
}

function isCommandEqual(local: SlashCommandDefinition, remote: any): boolean {
  if (local.name !== remote.name) return false;
  if (local.description !== remote.description) return false;

  const localDmPermission = !local.guildOnly;
  const remoteDmPermission = remote.dm_permission ?? true;
  if (localDmPermission !== remoteDmPermission) return false;

  return areOptionsEqual(local.options, remote.options);
}

export class CommandManager {
  private commands = new Collection<string, SlashCommandDefinition>();
  private cooldowns = new Collection<string, Collection<string, number>>();
  private defaultDuplicatePolicy: DuplicatePolicy = 'warn';

  constructor(private readonly client: BotClient) {}

  /**
   * Set default policy for handling duplicate command registrations.
   */
  setDefaultDuplicatePolicy(policy: DuplicatePolicy): this {
    this.defaultDuplicatePolicy = policy;
    return this;
  }

  /**
   * Register a single slash command.
   * Prevents accidental duplicate registration according to the configured duplicatePolicy.
   */
  register(command: SlashCommandDefinition, options?: RegisterOptions): this {
    const policy = options?.duplicatePolicy ?? this.defaultDuplicatePolicy;

    if (this.commands.has(command.name)) {
      switch (policy) {
        case 'ignore':
          return this;
        case 'warn':
          this.client.logger.warn(
            `Duplicate command "${command.name}" detected. Keeping original registration and skipping duplicate.`,
          );
          return this;
        case 'throw':
          throw new Error(
            `Duplicate command registered: "${command.name}". A command with this name already exists.`,
          );
        case 'replace':
          this.client.logger.debug(`Replacing previously registered command "${command.name}"`);
          break;
      }
    }

    this.commands.set(command.name, command);
    return this;
  }

  /**
   * Register multiple slash commands.
   */
  registerMany(commands: SlashCommandDefinition[], options?: RegisterOptions): this {
    for (const cmd of commands) {
      this.register(cmd, options);
    }
    return this;
  }

  get(name: string): SlashCommandDefinition | undefined {
    return this.commands.get(name);
  }

  getAll(): SlashCommandDefinition[] {
    return Array.from(this.commands.values());
  }

  has(name: string): boolean {
    return this.commands.has(name);
  }

  /**
   * Intelligently deploys registered slash commands to Discord REST API.
   * 
   * Compares local commands with already deployed remote commands. If no changes are detected,
   * it skips the deployment to prevent duplicate registrations and Discord API rate limits!
   */
  async deploy(guildId?: string, options: DeployOptions = {}): Promise<DeployResult> {
    const token = this.client.token;
    if (!token) {
      throw new Error('Bot token is required to deploy slash commands.');
    }

    const rest = new REST({ version: '10' }).setToken(token);
    const clientId = this.client.user?.id ?? (await this.fetchClientId(rest));
    const scope: 'global' | 'guild' = guildId ? 'guild' : 'global';

    const route = guildId
      ? Routes.applicationGuildCommands(clientId, guildId)
      : Routes.applicationCommands(clientId);

    // Fetch existing remote commands from Discord
    let remoteCommands: any[] = [];
    try {
      remoteCommands = (await rest.get(route)) as any[];
    } catch (err) {
      this.client.logger.warn(
        `Failed to fetch existing remote commands from Discord: ${String(err)}. Will proceed with fresh deploy.`,
      );
    }

    const localCommands = this.getAll();
    const remoteByName = new Map(remoteCommands.map((c) => [c.name, c]));

    let newCount = 0;
    let updatedCount = 0;
    let hasChanges = false;

    for (const local of localCommands) {
      const remote = remoteByName.get(local.name);
      if (!remote) {
        newCount++;
        hasChanges = true;
      } else if (!isCommandEqual(local, remote)) {
        updatedCount++;
        hasChanges = true;
      }
    }

    const localNames = new Set(localCommands.map((c) => c.name));
    let deletedCount = 0;
    for (const remote of remoteCommands) {
      if (!localNames.has(remote.name)) {
        deletedCount++;
        hasChanges = true;
      }
    }

    if (!hasChanges && !options.force) {
      this.client.logger.info(
        `[Commands] All ${localCommands.length} commands are already in sync with Discord (${scope}). Skipping deployment.`,
      );
      return {
        deployed: false,
        totalCommands: localCommands.length,
        newCount: 0,
        updatedCount: 0,
        deletedCount: 0,
        scope,
      };
    }

    this.client.logger.info(
      `[Commands] Syncing ${localCommands.length} commands to Discord (${scope}) [${newCount} new, ${updatedCount} updated, ${deletedCount} removed]...`,
    );

    const body: ApplicationCommandDataResolvable[] = localCommands.map((cmd) => ({
      name: cmd.name,
      description: cmd.description,
      options: cmd.options,
      dmPermission: !cmd.guildOnly,
    }));

    await rest.put(route, { body });

    this.client.logger.info(
      `[Commands] Successfully synchronized ${localCommands.length} slash commands with Discord!`,
    );

    return {
      deployed: true,
      totalCommands: localCommands.length,
      newCount,
      updatedCount,
      deletedCount,
      scope,
    };
  }

  /**
   * Deletes all commands deployed to a specific guild or globally.
   * Useful when clearing duplicate commands from testing guilds.
   */
  async clear(guildId?: string): Promise<void> {
    const token = this.client.token;
    if (!token) throw new Error('Bot token is required to clear commands.');

    const rest = new REST({ version: '10' }).setToken(token);
    const clientId = this.client.user?.id ?? (await this.fetchClientId(rest));

    const route = guildId
      ? Routes.applicationGuildCommands(clientId, guildId)
      : Routes.applicationCommands(clientId);

    await rest.put(route, { body: [] });
    this.client.logger.info(`[Commands] Cleared all slash commands for ${guildId ? `guild ${guildId}` : 'global'}.`);
  }

  private async fetchClientId(rest: REST): Promise<string> {
    const current = (await rest.get(Routes.oauth2CurrentApplication())) as { id: string };
    return current.id;
  }

  async handleInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
    const command = this.commands.get(interaction.commandName);
    if (!command) return;

    const ctx = new CommandContext(this.client, interaction);

    // 1. Guild-only check
    if (command.guildOnly && !interaction.inGuild()) {
      await ctx.replyError('Guild Only', 'This command can only be used inside a server.');
      return;
    }

    // 2. Owner-only check
    if (command.ownerOnly && !this.client.isOwner(interaction.user.id)) {
      await ctx.replyError('Permission Denied', 'This command is restricted to bot developers.');
      return;
    }

    // 3. User permissions check
    if (command.userPermissions && command.userPermissions.length > 0 && interaction.inCachedGuild()) {
      const missing = interaction.memberPermissions.missing(command.userPermissions);
      if (missing.length > 0) {
        await ctx.replyError(
          'Missing Permissions',
          `You require the following permission(s): \`${missing.join(', ')}\``,
        );
        return;
      }
    }

    // 4. Bot permissions check
    if (command.botPermissions && command.botPermissions.length > 0 && interaction.inCachedGuild()) {
      const botMember = interaction.guild.members.me;
      if (botMember) {
        const missing = botMember.permissions.missing(command.botPermissions);
        if (missing.length > 0) {
          await ctx.replyError(
            'Bot Missing Permissions',
            `I need the following permission(s) to execute this: \`${missing.join(', ')}\``,
          );
          return;
        }
      }
    }

    // 5. Cooldown check
    if (command.cooldown && command.cooldown > 0) {
      if (!this.cooldowns.has(command.name)) {
        this.cooldowns.set(command.name, new Collection());
      }

      const now = Date.now();
      const timestamps = this.cooldowns.get(command.name)!;
      const cooldownAmount = command.cooldown * 1000;

      if (timestamps.has(interaction.user.id)) {
        const expirationTime = timestamps.get(interaction.user.id)! + cooldownAmount;
        if (now < expirationTime) {
          const timeLeft = ((expirationTime - now) / 1000).toFixed(1);
          await ctx.replyWarning(
            'Cooldown Active',
            `Please wait **${timeLeft}s** before using \`/${command.name}\` again.`,
            true,
          );
          return;
        }
      }

      timestamps.set(interaction.user.id, now);
      setTimeout(() => timestamps.delete(interaction.user.id), cooldownAmount);
    }

    // Execute command with error catching
    try {
      await command.run(ctx);
    } catch (error) {
      this.client.logger.error(`Error executing command "/${command.name}":`, error);
      const errorMessage = 'An unexpected error occurred while running this command.';
      if (interaction.deferred || interaction.replied) {
        await ctx.replyError('Execution Error', errorMessage);
      } else {
        await ctx.replyError('Execution Error', errorMessage, true);
      }
    }
  }

  async handleAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const command = this.commands.get(interaction.commandName);
    if (!command || !command.autocomplete) return;

    const ctx = new AutocompleteContext(this.client, interaction);
    try {
      await command.autocomplete(ctx);
    } catch (error) {
      this.client.logger.error(`Autocomplete error for "/${command.name}":`, error);
    }
  }
}
