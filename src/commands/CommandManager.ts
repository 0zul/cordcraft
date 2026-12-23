import {
  ApplicationCommandType,
  Collection,
  REST,
  Routes,
  type ChatInputCommandInteraction,
  type AutocompleteInteraction,
  type ApplicationCommandDataResolvable,
  type ApplicationCommandOptionData,
  type ContextMenuCommandInteraction,
  type Message,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import {
  AutocompleteContext,
  CommandContext,
  MessageCommandContext,
  PrefixCommandContext,
  UserCommandContext,
} from '../core/Context.js';
import type {
  AnyCommandDefinition,
  ApplicationCommandDefinition,
  MessageCommandDefinition,
  PrefixCommandDefinition,
  SlashCommandDefinition,
  UserCommandDefinition,
} from './types.js';

export function parsePrefixArgs(input: string): string[] {
  const args: string[] = [];
  const regex = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? '';
    args.push(token.replace(/\\(["'])/g, '$1'));
  }
  return args;
}

export type DuplicatePolicy = 'warn' | 'ignore' | 'replace' | 'throw';

export type CatalogCommandKind = 'slash' | 'prefix' | 'user' | 'message';

export interface CatalogCommandEntry {
  name: string;
  kind: CatalogCommandKind;
  description: string;
  category: string;
  aliases?: string[];
  usage?: string;
  cooldown?: number;
  guildOnly?: boolean;
  ownerOnly?: boolean;
  options?: { name: string; description: string; required?: boolean }[];
  subcommands?: { name: string; description: string }[];
  groups?: { name: string; description: string; subcommands: { name: string; description: string }[] }[];
}

export interface CommandCatalogOptions {
  /** Include owner-only commands in the catalog (defaults to false) */
  includeOwnerOnly?: boolean;
  /** Optional category filter (case-insensitive) */
  category?: string;
  /** Optional command kind filter */
  kinds?: CatalogCommandKind[];
  /** Fallback category name for uncategorized commands (defaults to 'General') */
  defaultCategory?: string;
}

export interface CommandCatalog {
  total: number;
  categories: Record<string, CatalogCommandEntry[]>;
  all: CatalogCommandEntry[];
}

export interface RegisterOptions {
  /** How to handle registering a command with a name that is already registered. Default: 'warn' */
  duplicatePolicy?: DuplicatePolicy;
}

export interface DeployOptions {
  /** If true, forces deployment to Discord API even if commands are identical. Default: false */
  force?: boolean;
  /** Override dev guild ID used for `devOnly` / `scope: 'guild'` commands. Defaults to `client.config.bot.guildId`. */
  devGuildId?: string;
  /** If true, skips auto-deploying guild-scoped commands during a global `deploy()`. Default: false */
  skipGuildScoped?: boolean;
  /** Optional custom REST-like client (useful for testing or custom REST proxies) */
  rest?: Pick<REST, 'get' | 'put'>;
}

export interface DeployResult {
  deployed: boolean;
  totalCommands: number;
  newCount: number;
  updatedCount: number;
  deletedCount: number;
  scope: 'global' | 'guild';
  /** Target guild ID when `scope === 'guild'` */
  guildId?: string;
  /** Per-guild deployment results when guild-scoped commands were also synced during a global deploy */
  guildResults?: Record<string, DeployResult>;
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

function isCommandEqual(local: AnyCommandDefinition, remote: any): boolean {
  const localType = local.type ?? ApplicationCommandType.ChatInput;
  const remoteType = remote.type ?? ApplicationCommandType.ChatInput;

  if (localType !== remoteType) return false;
  if (local.name !== remote.name) return false;

  const localDmPermission = !local.guildOnly;
  const remoteDmPermission = remote.dm_permission ?? true;
  if (localDmPermission !== remoteDmPermission) return false;

  if (localType === ApplicationCommandType.ChatInput) {
    const slash = local as SlashCommandDefinition;
    if (slash.description !== remote.description) return false;
    return areOptionsEqual(slash.options, remote.options);
  }

  // Context menu commands (User / Message) do not have description or options
  return true;
}

export class CommandManager {
  private commands = new Collection<string, SlashCommandDefinition>();
  private userCommands = new Collection<string, UserCommandDefinition>();
  private messageCommands = new Collection<string, MessageCommandDefinition>();
  private prefixCommands = new Collection<string, PrefixCommandDefinition>();
  private prefixAliases = new Map<string, string>();
  private cooldowns = new Collection<string, Collection<string, number>>();
  private cacheCooldownsEnabled = false;
  private defaultDuplicatePolicy: DuplicatePolicy = 'warn';

  constructor(private readonly client: BotClient) {}

  /**
   * Enable or disable CacheManager-backed cooldowns (persists across restarts and syncs across shards when Redis is configured).
   */
  useCacheCooldowns(enabled = true): this {
    this.cacheCooldownsEnabled = enabled;
    return this;
  }

  /**
   * Set default policy for handling duplicate command registrations.
   */
  setDefaultDuplicatePolicy(policy: DuplicatePolicy): this {
    this.defaultDuplicatePolicy = policy;
    return this;
  }

  /**
   * Register any command (Slash Command, User Context Menu, or Message Context Menu).
   */
  register(command: AnyCommandDefinition, options?: RegisterOptions): this {
    if (command.type === 'prefix') {
      return this.registerPrefixCommand(command, options);
    }

    const type = command.type ?? ApplicationCommandType.ChatInput;

    if (type === ApplicationCommandType.User) {
      return this.registerUserCommand(command as UserCommandDefinition, options);
    }

    if (type === ApplicationCommandType.Message) {
      return this.registerMessageCommand(command as MessageCommandDefinition, options);
    }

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

    this.commands.set(command.name, command as SlashCommandDefinition);
    return this;
  }

  /**
   * Register a User Context Menu command.
   */
  registerUserCommand(command: UserCommandDefinition, options?: RegisterOptions): this {
    const policy = options?.duplicatePolicy ?? this.defaultDuplicatePolicy;

    if (this.userCommands.has(command.name)) {
      switch (policy) {
        case 'ignore':
          return this;
        case 'warn':
          this.client.logger.warn(
            `Duplicate User command "${command.name}" detected. Keeping original registration.`,
          );
          return this;
        case 'throw':
          throw new Error(`Duplicate User command registered: "${command.name}".`);
        case 'replace':
          this.client.logger.debug(`Replacing User command "${command.name}"`);
          break;
      }
    }

    this.userCommands.set(command.name, command);
    return this;
  }

  /**
   * Register a Message Context Menu command.
   */
  registerMessageCommand(command: MessageCommandDefinition, options?: RegisterOptions): this {
    const policy = options?.duplicatePolicy ?? this.defaultDuplicatePolicy;

    if (this.messageCommands.has(command.name)) {
      switch (policy) {
        case 'ignore':
          return this;
        case 'warn':
          this.client.logger.warn(
            `Duplicate Message command "${command.name}" detected. Keeping original registration.`,
          );
          return this;
        case 'throw':
          throw new Error(`Duplicate Message command registered: "${command.name}".`);
        case 'replace':
          this.client.logger.debug(`Replacing Message command "${command.name}"`);
          break;
      }
    }

    this.messageCommands.set(command.name, command);
    return this;
  }

  /**
   * Register multiple commands (Slash, User, or Message).
   */
  registerMany(commands: AnyCommandDefinition[], options?: RegisterOptions): this {
    for (const cmd of commands) {
      this.register(cmd, options);
    }
    return this;
  }

  /**
   * Register a prefix-based (message) command with optional aliases.
   */
  registerPrefixCommand(command: PrefixCommandDefinition, options?: RegisterOptions): this {
    const name = command.name.toLowerCase();
    const policy = options?.duplicatePolicy ?? this.defaultDuplicatePolicy;

    if (this.prefixCommands.has(name)) {
      switch (policy) {
        case 'ignore':
          return this;
        case 'warn':
          this.client.logger.warn(
            `Duplicate prefix command "${name}" detected. Keeping original registration.`,
          );
          return this;
        case 'throw':
          throw new Error(`Duplicate prefix command registered: "${name}".`);
        case 'replace':
          this.unregister(name, 'prefix');
          break;
      }
    }

    const normalized: PrefixCommandDefinition = {
      ...command,
      type: 'prefix',
      name,
      aliases: command.aliases?.map((a) => a.toLowerCase()),
    };

    this.prefixCommands.set(name, normalized);
    for (const alias of normalized.aliases ?? []) {
      this.prefixAliases.set(alias, name);
    }
    return this;
  }

  /**
   * Unregister a command by name and optional type.
   */
  unregister(
    name: string,
    type: ApplicationCommandType | 'prefix' = ApplicationCommandType.ChatInput,
  ): boolean {
    if (type === 'prefix') {
      const lower = name.toLowerCase();
      const existing = this.prefixCommands.get(lower);
      if (!existing) return false;
      for (const alias of existing.aliases ?? []) {
        if (this.prefixAliases.get(alias) === lower) {
          this.prefixAliases.delete(alias);
        }
      }
      return this.prefixCommands.delete(lower);
    } else if (type === ApplicationCommandType.User) {
      return this.userCommands.delete(name);
    } else if (type === ApplicationCommandType.Message) {
      return this.messageCommands.delete(name);
    } else {
      return this.commands.delete(name);
    }
  }

  getPrefixCommand(nameOrAlias: string): PrefixCommandDefinition | undefined {
    const lower = nameOrAlias.toLowerCase();
    const canonical = this.prefixAliases.get(lower) ?? lower;
    return this.prefixCommands.get(canonical);
  }

  getPrefixCommands(): Collection<string, PrefixCommandDefinition> {
    return this.prefixCommands;
  }

  getAllPrefixCommands(): PrefixCommandDefinition[] {
    return Array.from(this.prefixCommands.values());
  }

  /** Total number of registered prefix commands */
  get prefixCommandCount(): number {
    return this.prefixCommands.size;
  }

  /**
   * Build a structured, category-grouped catalog of all registered slash, prefix,
   * user context, and message context commands — ideal for `/help` menus and dashboards.
   */
  getCatalog(options: CommandCatalogOptions = {}): CommandCatalog {
    const includeOwnerOnly = options.includeOwnerOnly ?? false;
    const defaultCategory = options.defaultCategory ?? 'General';
    const allowedKinds = options.kinds ? new Set(options.kinds) : null;
    const categoryFilter = options.category?.toLowerCase();

    const entries: CatalogCommandEntry[] = [];

    const pushIfMatches = (entry: CatalogCommandEntry) => {
      if (!includeOwnerOnly && entry.ownerOnly) return;
      if (allowedKinds && !allowedKinds.has(entry.kind)) return;
      if (categoryFilter && entry.category.toLowerCase() !== categoryFilter) return;
      entries.push(entry);
    };

    for (const cmd of this.commands.values()) {
      const subcommands = cmd.subcommands
        ? Object.entries(cmd.subcommands).map(([name, s]) => ({
            name,
            description: s.description,
          }))
        : undefined;
      const groups = cmd.groups
        ? Object.entries(cmd.groups).map(([name, g]) => ({
            name,
            description: g.description,
            subcommands: Object.entries(g.subcommands).map(([sn, s]) => ({
              name: sn,
              description: s.description,
            })),
          }))
        : undefined;
      const simpleOptions = cmd.options
        ?.filter((o: any) => o.type !== 1 && o.type !== 2)
        .map((o: any) => ({
          name: o.name,
          description: o.description,
          required: Boolean(o.required),
        }));

      pushIfMatches({
        name: cmd.name,
        kind: 'slash',
        description: cmd.description,
        category: cmd.category ?? defaultCategory,
        cooldown: cmd.cooldown,
        guildOnly: cmd.guildOnly,
        ownerOnly: cmd.ownerOnly,
        options: simpleOptions && simpleOptions.length > 0 ? simpleOptions : undefined,
        subcommands,
        groups,
      });
    }

    for (const cmd of this.prefixCommands.values()) {
      pushIfMatches({
        name: cmd.name,
        kind: 'prefix',
        description: cmd.description ?? '',
        category: cmd.category ?? defaultCategory,
        aliases: cmd.aliases,
        usage: cmd.usage,
        cooldown: cmd.cooldown,
        guildOnly: cmd.guildOnly,
        ownerOnly: cmd.ownerOnly,
      });
    }

    for (const cmd of this.userCommands.values()) {
      pushIfMatches({
        name: cmd.name,
        kind: 'user',
        description: 'User Context Menu Command',
        category: cmd.category ?? defaultCategory,
        cooldown: cmd.cooldown,
        guildOnly: cmd.guildOnly,
        ownerOnly: cmd.ownerOnly,
      });
    }

    for (const cmd of this.messageCommands.values()) {
      pushIfMatches({
        name: cmd.name,
        kind: 'message',
        description: 'Message Context Menu Command',
        category: cmd.category ?? defaultCategory,
        cooldown: cmd.cooldown,
        guildOnly: cmd.guildOnly,
        ownerOnly: cmd.ownerOnly,
      });
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    const categories: Record<string, CatalogCommandEntry[]> = {};
    for (const entry of entries) {
      if (!categories[entry.category]) {
        categories[entry.category] = [];
      }
      categories[entry.category]!.push(entry);
    }

    return {
      total: entries.length,
      categories,
      all: entries,
    };
  }

  get(name: string): SlashCommandDefinition | undefined {
    return this.commands.get(name);
  }

  getUserCommand(name: string): UserCommandDefinition | undefined {
    return this.userCommands.get(name);
  }

  getMessageCommand(name: string): MessageCommandDefinition | undefined {
    return this.messageCommands.get(name);
  }

  getAll(): SlashCommandDefinition[] {
    return Array.from(this.commands.values());
  }

  getAllUserCommands(): UserCommandDefinition[] {
    return Array.from(this.userCommands.values());
  }

  getAllMessageCommands(): MessageCommandDefinition[] {
    return Array.from(this.messageCommands.values());
  }

  getAllDefinitions(): ApplicationCommandDefinition[] {
    return [
      ...Array.from(this.commands.values()),
      ...Array.from(this.userCommands.values()),
      ...Array.from(this.messageCommands.values()),
    ];
  }

  /**
   * Resolves target guild IDs for a command (application or prefix), or returns `null` if unscoped/global.
   * Returns an empty array `[]` if the command is marked `devOnly` / `scope: 'guild'` but no dev guild ID is configured.
   */
  getCommandGuildIds(cmd: AnyCommandDefinition, devGuildId?: string): string[] | null {
    const explicit = cmd.guildIds?.filter(Boolean) ?? [];
    const resolvedDevGuild =
      devGuildId ??
      this.client.config.bot.guildId ??
      process.env.DEV_GUILD_ID ??
      process.env.DISCORD_GUILD_ID;

    if (explicit.length > 0) {
      const ids = new Set(explicit);
      if (cmd.devOnly && resolvedDevGuild) {
        ids.add(resolvedDevGuild);
      }
      return Array.from(ids);
    }

    const isGuildScoped = cmd.devOnly || ('scope' in cmd && cmd.scope === 'guild');
    if (isGuildScoped) {
      return resolvedDevGuild ? [resolvedDevGuild] : [];
    }

    return null;
  }

  /**
   * Runtime defense-in-depth check for `devOnly`, `guildIds`, and `allowDm`.
   * - Unscoped commands always return `true`.
   * - In DMs (`!guildId`), allowed when `!guildOnly` and `allowDm` (defaults to `true` for `devOnly`, `false` for `guildIds`-only).
   * - In a guild, allowed only when `guildId` is in the resolved allowed guild IDs.
   */
  private isGuildScopeAllowed(
    command: AnyCommandDefinition,
    guildId: string | null | undefined,
  ): boolean {
    const allowedGuildIds = this.getCommandGuildIds(command);
    if (allowedGuildIds === null) return true;

    if (!guildId) {
      if (command.guildOnly) return false;
      const allowDm = command.allowDm ?? Boolean(command.devOnly);
      return allowDm;
    }

    return allowedGuildIds.includes(guildId);
  }

  has(name: string): boolean {
    return this.commands.has(name) || this.userCommands.has(name) || this.messageCommands.has(name);
  }

  /**
   * Intelligently deploys registered slash and context menu commands to Discord REST API.
   * Compares local commands with already deployed remote commands. If no changes are detected,
   * it skips the deployment to prevent duplicate registrations and Discord API rate limits!
   *
   * Supports per-command guild scoping (`guildIds`, `devOnly`, `scope: 'guild'`):
   * - When deploying globally (`guildId` omitted), guild-scoped commands are excluded from the
   *   global payload and automatically deployed to each of their target guilds.
   * - When deploying to a specific `guildId`, deploys all global commands plus any guild-scoped
   *   commands targeting that guild.
   */
  async deploy(guildId?: string, options: DeployOptions = {}): Promise<DeployResult> {
    const rest =
      options.rest ??
      (() => {
        const token = this.client.token;
        if (!token) {
          throw new Error('Bot token is required to deploy commands.');
        }
        return new REST({ version: '10' }).setToken(token);
      })();

    const clientId = this.client.user?.id ?? (await this.fetchClientId(rest));
    const allDefinitions = this.getAllDefinitions();

    // Case 1: Targeted single-guild deploy (e.g. dev/test guild)
    if (guildId) {
      const resolvedDevGuild =
        options.devGuildId ??
        this.client.config.bot.guildId ??
        process.env.DEV_GUILD_ID ??
        process.env.DISCORD_GUILD_ID;

      const guildCommands = allDefinitions.filter((cmd) => {
        const targetIds = this.getCommandGuildIds(cmd, options.devGuildId);
        if (targetIds === null) return true; // global commands included in targeted guild deploy
        if (targetIds.includes(guildId)) return true;
        // If devOnly/scope:'guild' has no explicit guildIds and no configured devGuildId, allow deploying to this guild
        if (
          (cmd.devOnly || cmd.scope === 'guild') &&
          (!cmd.guildIds || cmd.guildIds.length === 0) &&
          !resolvedDevGuild
        ) {
          return true;
        }
        return false;
      });

      return this.syncScope(rest, clientId, guildCommands, guildId, options);
    }

    // Case 2: Global deploy — partition global vs guild-scoped commands
    const globalCommands: ApplicationCommandDefinition[] = [];
    const guildMap = new Map<string, ApplicationCommandDefinition[]>();

    for (const cmd of allDefinitions) {
      const targetIds = this.getCommandGuildIds(cmd, options.devGuildId);
      if (targetIds === null) {
        globalCommands.push(cmd);
        continue;
      }

      if (targetIds.length === 0) {
        this.client.logger.warn(
          `[Commands] Skipping "${cmd.name}" (devOnly / guild-scoped) because no dev guildId or guildIds were configured.`,
        );
        continue;
      }

      for (const targetGuildId of targetIds) {
        if (!guildMap.has(targetGuildId)) {
          guildMap.set(targetGuildId, []);
        }
        guildMap.get(targetGuildId)!.push(cmd);
      }
    }

    const globalResult = await this.syncScope(rest, clientId, globalCommands, undefined, options);

    if (!options.skipGuildScoped && guildMap.size > 0) {
      const guildResults: Record<string, DeployResult> = {};
      for (const [targetGuildId, cmds] of guildMap.entries()) {
        guildResults[targetGuildId] = await this.syncScope(
          rest,
          clientId,
          cmds,
          targetGuildId,
          options,
        );
      }
      globalResult.guildResults = guildResults;
    }

    return globalResult;
  }

  private async syncScope(
    rest: Pick<REST, 'get' | 'put'>,
    clientId: string,
    localCommands: ApplicationCommandDefinition[],
    guildId: string | undefined,
    options: DeployOptions,
  ): Promise<DeployResult> {
    const scope: 'global' | 'guild' = guildId ? 'guild' : 'global';
    const scopeLabel = guildId ? `guild:${guildId}` : 'global';

    const route = guildId
      ? Routes.applicationGuildCommands(clientId, guildId)
      : Routes.applicationCommands(clientId);

    // Fetch existing remote commands from Discord
    let remoteCommands: any[] = [];
    try {
      remoteCommands = (await rest.get(route)) as any[];
    } catch (err) {
      this.client.logger.warn(
        `Failed to fetch existing remote commands from Discord (${scopeLabel}): ${String(err)}. Will proceed with fresh deploy.`,
      );
    }

    // Unique key: `${type ?? 1}:${name}`
    const remoteByKey = new Map(
      remoteCommands.map((c) => [`${c.type ?? ApplicationCommandType.ChatInput}:${c.name}`, c]),
    );

    let newCount = 0;
    let updatedCount = 0;
    let hasChanges = false;

    for (const local of localCommands) {
      const type = local.type ?? ApplicationCommandType.ChatInput;
      const key = `${type}:${local.name}`;
      const remote = remoteByKey.get(key);

      if (!remote) {
        newCount++;
        hasChanges = true;
      } else if (!isCommandEqual(local, remote)) {
        updatedCount++;
        hasChanges = true;
      }
    }

    const localKeys = new Set(
      localCommands.map((c) => `${c.type ?? ApplicationCommandType.ChatInput}:${c.name}`),
    );
    let deletedCount = 0;
    for (const remote of remoteCommands) {
      const key = `${remote.type ?? ApplicationCommandType.ChatInput}:${remote.name}`;
      if (!localKeys.has(key)) {
        deletedCount++;
        hasChanges = true;
      }
    }

    if (!hasChanges && !options.force) {
      this.client.logger.info(
        `[Commands] All ${localCommands.length} commands are already in sync with Discord (${scopeLabel}). Skipping deployment.`,
      );
      return {
        deployed: false,
        totalCommands: localCommands.length,
        newCount: 0,
        updatedCount: 0,
        deletedCount: 0,
        scope,
        ...(guildId ? { guildId } : {}),
      };
    }

    this.client.logger.info(
      `[Commands] Syncing ${localCommands.length} commands to Discord (${scopeLabel}) [${newCount} new, ${updatedCount} updated, ${deletedCount} removed]...`,
    );

    const body: ApplicationCommandDataResolvable[] = localCommands.map((cmd) => {
      const type = cmd.type ?? ApplicationCommandType.ChatInput;
      if (type === ApplicationCommandType.User || type === ApplicationCommandType.Message) {
        return {
          type,
          name: cmd.name,
          dmPermission: !cmd.guildOnly,
        };
      }

      const slash = cmd as SlashCommandDefinition;
      return {
        type: ApplicationCommandType.ChatInput,
        name: slash.name,
        description: slash.description,
        options: slash.options,
        dmPermission: !slash.guildOnly,
      };
    });

    await rest.put(route, { body });

    this.client.logger.info(
      `[Commands] Successfully synchronized ${localCommands.length} commands with Discord (${scopeLabel})!`,
    );

    return {
      deployed: true,
      totalCommands: localCommands.length,
      newCount,
      updatedCount,
      deletedCount,
      scope,
      ...(guildId ? { guildId } : {}),
    };
  }

  /**
   * Deletes all commands deployed to a specific guild or globally.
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
    this.client.logger.info(`[Commands] Cleared all commands for ${guildId ? `guild ${guildId}` : 'global'}.`);
  }

  private async fetchClientId(rest: Pick<REST, 'get'>): Promise<string> {
    const current = (await rest.get(Routes.oauth2CurrentApplication())) as { id: string };
    return current.id;
  }

  private async checkCooldown(
    commandName: string,
    userId: string,
    cooldownSec?: number,
  ): Promise<number | null> {
    if (!cooldownSec || cooldownSec <= 0) return null;

    const now = Date.now();
    const cooldownAmount = cooldownSec * 1000;

    if (this.cacheCooldownsEnabled && this.client.cache) {
      const cacheKey = `cc:cooldown:${commandName}:${userId}`;
      const expiresAt = await this.client.cache.get<number>(cacheKey);
      if (typeof expiresAt === 'number' && now < expiresAt) {
        return (expiresAt - now) / 1000;
      }
      await this.client.cache.set(cacheKey, now + cooldownAmount, Math.ceil(cooldownSec));
      return null;
    }

    if (!this.cooldowns.has(commandName)) {
      this.cooldowns.set(commandName, new Collection());
    }

    const timestamps = this.cooldowns.get(commandName)!;

    if (timestamps.has(userId)) {
      const expirationTime = timestamps.get(userId)! + cooldownAmount;
      if (now < expirationTime) {
        return (expirationTime - now) / 1000;
      }
    }

    timestamps.set(userId, now);
    const timer = setTimeout(() => timestamps.delete(userId), cooldownAmount);
    if (typeof timer.unref === 'function') timer.unref();
    return null;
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

    // 1b. Runtime devOnly / guildIds scope enforcement (defense-in-depth)
    if (!this.isGuildScopeAllowed(command, interaction.guildId)) {
      await ctx.replyError(
        'Restricted Command',
        'This command is not available in this server or channel.',
        true,
      );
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
    const remainingCooldown = await this.checkCooldown(command.name, interaction.user.id, command.cooldown);
    if (remainingCooldown !== null) {
      await ctx.replyWarning(
        'Cooldown Active',
        `Please wait **${remainingCooldown.toFixed(1)}s** before using \`/${command.name}\` again.`,
        true,
      );
      return;
    }

    // 6. Precondition guards & middleware pipeline (global middlewares + command-level guards)
    const guardResult = await this.client.guards.execute(ctx, command.guards ?? []);
    if (!guardResult.allowed) {
      if (guardResult.error) {
        this.client.logger.error(`Error in guard execution for "/${command.name}":`, guardResult.error);
        if (!interaction.replied && !interaction.deferred) {
          await ctx.replyError('Execution Error', 'An error occurred during security/guard verification.');
        }
      }
      return;
    }

    // Execute command with error catching
    const startTime = Date.now();
    try {
      if (command.run) {
        await command.run(ctx);
      }
      const durationSeconds = (Date.now() - startTime) / 1000;
      this.client.metrics?.commandsTotal.inc({ command: command.name, status: 'success' });
      this.client.metrics?.commandDurationSeconds.observe({ command: command.name }, durationSeconds);
    } catch (error) {
      const durationSeconds = (Date.now() - startTime) / 1000;
      this.client.metrics?.commandsTotal.inc({ command: command.name, status: 'error' });
      this.client.metrics?.commandDurationSeconds.observe({ command: command.name }, durationSeconds);
      this.client.logger.error(`Error executing command "/${command.name}":`, error);
      const handled = await this.client.handleError(error, 'slash', {
        name: command.name,
        ctx,
      });
      if (!handled) {
        const errorMessage = 'An unexpected error occurred while running this command.';
        if (interaction.deferred || interaction.replied) {
          await ctx.replyError('Execution Error', errorMessage);
        } else {
          await ctx.replyError('Execution Error', errorMessage, true);
        }
      }
    }
  }

  async handleContextMenu(interaction: ContextMenuCommandInteraction): Promise<void> {
    if (interaction.isUserContextMenuCommand()) {
      const command = this.userCommands.get(interaction.commandName);
      if (!command) return;

      const ctx = new UserCommandContext(this.client, interaction);

      if (command.guildOnly && !interaction.inGuild()) {
        await ctx.replyError('Guild Only', 'This command can only be used inside a server.');
        return;
      }

      if (!this.isGuildScopeAllowed(command, interaction.guildId)) {
        await ctx.replyError(
          'Restricted Command',
          'This command is not available in this server or channel.',
          true,
        );
        return;
      }

      if (command.ownerOnly && !this.client.isOwner(interaction.user.id)) {
        await ctx.replyError('Permission Denied', 'This command is restricted to bot developers.');
        return;
      }

      if (command.userPermissions && command.userPermissions.length > 0 && interaction.inCachedGuild()) {
        const missing = interaction.memberPermissions.missing(command.userPermissions);
        if (missing.length > 0) {
          await ctx.replyError(
            'Missing Permissions',
            `You require: \`${missing.join(', ')}\``,
          );
          return;
        }
      }

      const remainingCooldown = await this.checkCooldown(`user:${command.name}`, interaction.user.id, command.cooldown);
      if (remainingCooldown !== null) {
        await ctx.replyWarning(
          'Cooldown Active',
          `Please wait **${remainingCooldown.toFixed(1)}s** before using this again.`,
          true,
        );
        return;
      }

      const guardResult = await this.client.guards.execute(ctx, command.guards ?? []);
      if (!guardResult.allowed) {
        if (guardResult.error) {
          this.client.logger.error(`Error in guard for User command "${command.name}":`, guardResult.error);
        }
        return;
      }

      try {
        await command.run(ctx);
      } catch (error) {
        this.client.logger.error(`Error in User command "${command.name}":`, error);
        if (!interaction.replied && !interaction.deferred) {
          await ctx.replyError('Execution Error', 'An error occurred while executing this context menu command.');
        }
      }
    } else if (interaction.isMessageContextMenuCommand()) {
      const command = this.messageCommands.get(interaction.commandName);
      if (!command) return;

      const ctx = new MessageCommandContext(this.client, interaction);

      if (command.guildOnly && !interaction.inGuild()) {
        await ctx.replyError('Guild Only', 'This command can only be used inside a server.');
        return;
      }

      if (!this.isGuildScopeAllowed(command, interaction.guildId)) {
        await ctx.replyError(
          'Restricted Command',
          'This command is not available in this server or channel.',
          true,
        );
        return;
      }

      if (command.ownerOnly && !this.client.isOwner(interaction.user.id)) {
        await ctx.replyError('Permission Denied', 'This command is restricted to bot developers.');
        return;
      }

      if (command.userPermissions && command.userPermissions.length > 0 && interaction.inCachedGuild()) {
        const missing = interaction.memberPermissions.missing(command.userPermissions);
        if (missing.length > 0) {
          await ctx.replyError(
            'Missing Permissions',
            `You require: \`${missing.join(', ')}\``,
          );
          return;
        }
      }

      const remainingCooldown = await this.checkCooldown(`message:${command.name}`, interaction.user.id, command.cooldown);
      if (remainingCooldown !== null) {
        await ctx.replyWarning(
          'Cooldown Active',
          `Please wait **${remainingCooldown.toFixed(1)}s** before using this again.`,
          true,
        );
        return;
      }

      const guardResult = await this.client.guards.execute(ctx, command.guards ?? []);
      if (!guardResult.allowed) {
        if (guardResult.error) {
          this.client.logger.error(`Error in guard for Message command "${command.name}":`, guardResult.error);
        }
        return;
      }

      try {
        await command.run(ctx);
      } catch (error) {
        this.client.logger.error(`Error in Message command "${command.name}":`, error);
        if (!interaction.replied && !interaction.deferred) {
          await ctx.replyError('Execution Error', 'An error occurred while executing this context menu command.');
        }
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

  /**
   * Dispatch a Discord `messageCreate` event to matching prefix commands.
   */
  async handleMessage(message: Message): Promise<void> {
    if (this.prefixCommands.size === 0) return;
    if (!message || message.author?.bot) return;
    const content = message.content?.trim();
    if (!content) return;

    const prefixes = await this.client.resolvePrefixes(message);
    if (prefixes.length === 0) return;

    // Sort longest prefix first so e.g. '!!' matches before '!'
    const matchedPrefix = [...prefixes]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .find((p) => content.startsWith(p));

    if (!matchedPrefix) return;

    const afterPrefix = content.slice(matchedPrefix.length).trim();
    if (!afterPrefix) return;

    const firstSpace = afterPrefix.search(/\s/);
    const invokedName = (firstSpace === -1 ? afterPrefix : afterPrefix.slice(0, firstSpace)).toLowerCase();
    const rawArgs = firstSpace === -1 ? '' : afterPrefix.slice(firstSpace).trim();

    const command = this.getPrefixCommand(invokedName);
    if (!command) return;

    const args = rawArgs.length > 0 ? parsePrefixArgs(rawArgs) : [];
    const ctx = new PrefixCommandContext(
      this.client,
      message,
      args,
      rawArgs,
      matchedPrefix,
      invokedName,
    );

    // 1. Guild-only check
    if (command.guildOnly && !message.guild) {
      await ctx.replyError('Guild Only', 'This command can only be used inside a server.');
      return;
    }

    // 1b. Runtime devOnly / guildIds scope enforcement (silently ignored to avoid leaking existence in public guilds)
    if (!this.isGuildScopeAllowed(command, message.guild?.id ?? message.guildId)) {
      return;
    }

    // 2. Owner-only check
    if (command.ownerOnly && !this.client.isOwner(message.author.id)) {
      await ctx.replyError('Permission Denied', 'This command is restricted to bot developers.');
      return;
    }

    // 3. User permissions check
    if (command.userPermissions && command.userPermissions.length > 0 && message.member) {
      const missing = message.member.permissions?.missing?.(command.userPermissions) ?? [];
      if (missing.length > 0) {
        await ctx.replyError(
          'Missing Permissions',
          `You require the following permission(s): \`${missing.join(', ')}\``,
        );
        return;
      }
    }

    // 4. Bot permissions check
    if (command.botPermissions && command.botPermissions.length > 0 && message.guild?.members?.me) {
      const missing = message.guild.members.me.permissions?.missing?.(command.botPermissions) ?? [];
      if (missing.length > 0) {
        await ctx.replyError(
          'Bot Missing Permissions',
          `I need the following permission(s) to execute this: \`${missing.join(', ')}\``,
        );
        return;
      }
    }

    // 5. Guards & middleware pipeline
    const guardResult = await this.client.guards.execute(ctx, command.guards ?? []);
    if (!guardResult.allowed) {
      if (guardResult.error) {
        this.client.logger.error(
          `Error in guard execution for "${matchedPrefix}${command.name}":`,
          guardResult.error,
        );
        await ctx.replyError('Execution Error', 'An error occurred during security/guard verification.');
      }
      return;
    }

    // 6. Cooldown check (recorded only after guards allow execution)
    const remainingCooldown = await this.checkCooldown(
      `prefix:${command.name}`,
      message.author.id,
      command.cooldown,
    );
    if (remainingCooldown !== null) {
      await ctx.replyWarning(
        'Cooldown Active',
        `Please wait **${remainingCooldown.toFixed(1)}s** before using \`${matchedPrefix}${command.name}\` again.`,
      );
      return;
    }

    // 7. Execute command with metrics & error handling
    const startTime = Date.now();
    try {
      await command.run(ctx);
      const durationSeconds = (Date.now() - startTime) / 1000;
      this.client.metrics?.commandsTotal.inc({ command: command.name, status: 'success' });
      this.client.metrics?.commandDurationSeconds.observe({ command: command.name }, durationSeconds);
    } catch (error) {
      const durationSeconds = (Date.now() - startTime) / 1000;
      this.client.metrics?.commandsTotal.inc({ command: command.name, status: 'error' });
      this.client.metrics?.commandDurationSeconds.observe({ command: command.name }, durationSeconds);
      this.client.logger.error(`Error executing prefix command "${matchedPrefix}${command.name}":`, error);
      const handled = await this.client.handleError(error, 'prefix', {
        name: command.name,
        ctx,
      });
      if (!handled) {
        await ctx.replyError('Execution Error', 'An unexpected error occurred while running this command.');
      }
    }
  }
}
