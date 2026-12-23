import {
  Client,
  type ClientOptions,
  GatewayIntentBits,
  type Interaction,
  type Message,
} from 'discord.js';
import { DatabaseManager } from '../database/DatabaseManager.js';
import type { DatabaseSetupConfig } from '../database/types.js';
import {
  CommandManager,
  type DeployOptions,
  type DeployResult,
  type DuplicatePolicy,
} from '../commands/CommandManager.js';
import { EventManager } from '../events/EventManager.js';
import { ComponentManager } from '../components/ComponentManager.js';
import { createLogger, type ILogger, type LoggerConfig } from '../utils/Logger.js';
import { resolveConfig } from '../config/ConfigManager.js';
import type { AppConfig, DeepPartial } from '../config/types.js';
import { MusicManager } from '../music/MusicManager.js';
import type { MusicConfig } from '../music/types.js';
import { MiddlewarePipeline } from '../guards/Pipeline.js';
import type { Guard } from '../guards/types.js';
import { ModuleLoader } from '../loader/ModuleLoader.js';
import type { LoadResult, ModuleLoaderOptions } from '../loader/types.js';
import { CacheManager } from '../cache/CacheManager.js';
import type { CacheConfig } from '../cache/types.js';
import { TaskScheduler } from '../tasks/TaskScheduler.js';
import { I18nManager } from '../i18n/I18nManager.js';
import type { I18nConfig } from '../i18n/types.js';
import { HealthManager } from '../health/HealthManager.js';
import { MetricsRegistry } from '../metrics/MetricsRegistry.js';
import { ShardIPC } from '../sharding/ShardIPC.js';
import { MassActionQueue } from '../queue/MassActionQueue.js';
import { EventDiffEngine } from '../events/EventDiffEngine.js';
import { AuditLogMatcher } from '../events/AuditLogMatcher.js';
import { WebhookManager } from '../webhooks/WebhookManager.js';
import {
  ErrorBoundary,
  type ErrorSource,
  type GlobalErrorHandler,
} from './ErrorBoundary.js';
import {
  configureEmojis,
  getFrameworkEmojis,
  type FrameworkEmojis,
} from '../helpers/Emojis.js';
import { PresenceManager } from '../presence/PresenceManager.js';
import type { PresenceManagerConfig } from '../presence/types.js';

export interface BotClientOptions extends Omit<ClientOptions, 'intents'> {
  /** Discord Gateway intents. Defaults to [Guilds, GuildVoiceStates] if omitted */
  intents?: ClientOptions['intents'];
  /** Optional custom or merged app configuration */
  config?: DeepPartial<AppConfig>;
  /** Database configuration: single driver config or multi-database allocation config */
  database?: DatabaseSetupConfig;
  /** Discord User IDs that have bot owner / superuser permissions */
  ownerIds?: string[];
  /**
   * Logger configuration or custom ILogger/Pino instance.
   * By default, uses Pino with beautiful colorized pino-pretty console logging.
   */
  logger?: ILogger | LoggerConfig;
  /**
   * Automatically deploy/sync slash commands upon bot start.
   * Pass true for global, or pass a guildId string for instant guild testing.
   * Will only deploy to Discord if commands have changed (prevents duplicate API registrations).
   */
  autoDeployCommands?: boolean | string;
  /** Policy for handling local duplicate command registrations ('warn' | 'ignore' | 'replace' | 'throw') */
  duplicateCommandPolicy?: DuplicatePolicy;
  /** Music audio nodes and playback configuration (Lavalink / NodeLink) */
  music?: MusicConfig;
  /** Optional Redis or in-memory caching and KeyValueStore configuration */
  cache?: CacheConfig;
  /** Built-in internationalization (i18n) configuration */
  i18n?: I18nConfig;
  /**
   * Prefix(es) for text/message commands. Supports a static string (e.g. `'!'`),
   * an array of prefixes (e.g. `['!', '?']`), or an async resolver function
   * for per-guild database prefixes. Defaults to `config.bot.prefix` (`'!'`).
   */
  prefix?:
    | string
    | string[]
    | ((message: Message, client: BotClient) => string | string[] | Promise<string | string[]>);
  /**
   * Allow mentioning the bot (`@BotName cmd`) as a prefix for text commands.
   * Defaults to `true`.
   */
  mentionPrefix?: boolean;
  /**
   * Customize emojis used across embeds, paginator buttons, and confirmation prompts.
   * Accepts Unicode emojis (`'✨'`), custom Discord emojis (`'<:ok:123456789>'`),
   * or Discord emoji objects (`{ id, name, animated }`).
   */
  emojis?: Partial<FrameworkEmojis>;
  /**
   * Built-in PresenceManager configuration (initial presence, interval rotation, template variables, persistence).
   * Note: `presence` is reserved by discord.js `ClientOptions` (`Client.presence: ClientPresence`).
   */
  presenceManager?: PresenceManagerConfig;
  /**
   * Store command cooldowns in `client.cache` (persists across restarts & syncs across shards with Redis).
   * Defaults to `false` (in-memory per-process cooldowns).
   */
  cacheCooldowns?: boolean;
}

export class BotClient extends Client {
  public readonly config: AppConfig;
  public readonly database: DatabaseManager;
  public readonly commands: CommandManager;
  public readonly events: EventManager;
  public readonly components: ComponentManager;
  public readonly music: MusicManager;
  public readonly guards: MiddlewarePipeline;
  public readonly loader: ModuleLoader;
  public readonly cache: CacheManager;
  public readonly tasks: TaskScheduler;
  public readonly i18n: I18nManager;
  public readonly health: HealthManager;
  public readonly metrics: MetricsRegistry;
  public readonly sharding: ShardIPC;
  public readonly queue: MassActionQueue;
  public readonly diffEngine: EventDiffEngine;
  public readonly auditLogs: AuditLogMatcher;
  public readonly webhooks: WebhookManager;
  public readonly errors: ErrorBoundary;
  public readonly presenceManager: PresenceManager;
  public readonly logger: ILogger;
  public readonly ownerIds: Set<string>;
  private readonly autoDeployConfig?: boolean | string;
  private readonly prefixOption?: BotClientOptions['prefix'];
  private readonly mentionPrefixEnabled: boolean;

  constructor(options: BotClientOptions = {}) {
    // 1. Resolve extensive configuration hierarchy
    const resolvedConfig = resolveConfig({
      ...options.config,
      bot: {
        ownerIds: options.ownerIds,
        ...options.config?.bot,
      },
      database: options.database ?? options.config?.database,
      logger:
        typeof options.logger === 'object' && !('info' in options.logger)
          ? (options.logger as any)
          : options.config?.logger,
      commands: {
        autoDeploy: options.autoDeployCommands ?? options.config?.commands?.autoDeploy,
        duplicatePolicy:
          options.duplicateCommandPolicy ?? options.config?.commands?.duplicatePolicy,
      },
      music: options.music ?? options.config?.music,
    });

    const defaultIntents = [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
    ];
    const intents = options.intents ?? resolvedConfig.bot.intents ?? defaultIntents;

    super({ ...options, intents: intents as any });

    this.config = resolvedConfig;

    // 2. Initialize Database Manager
    this.database = new DatabaseManager(this.config.database);

    // 3. Initialize Command Manager & Deduplication
    this.commands = new CommandManager(this);
    if (this.config.commands.duplicatePolicy) {
      this.commands.setDefaultDuplicatePolicy(this.config.commands.duplicatePolicy);
    }
    if (options.cacheCooldowns) {
      this.commands.useCacheCooldowns(true);
    }

    // 4. Initialize Event & Component Managers
    this.events = new EventManager(this);
    this.components = new ComponentManager(this);

    // 5. Initialize Logger (Pino by default, or custom)
    if (options.logger && typeof (options.logger as ILogger).info === 'function') {
      this.logger = options.logger as ILogger;
    } else {
      this.logger = createLogger(this.config.logger);
    }

    // 6. Initialize Lavalink / NodeLink Music Manager
    this.music = new MusicManager(this, this.config.music);

    // 7. Initialize Middleware Guards Pipeline & Module Loader
    this.guards = new MiddlewarePipeline();
    this.loader = new ModuleLoader(this);

    // 8. Initialize Cache, Tasks, i18n, and Health subsystems
    this.cache = new CacheManager(options.cache);
    this.tasks = new TaskScheduler(this);
    this.i18n = new I18nManager(options.i18n);
    this.health = new HealthManager(this);

    // 9. Initialize Metrics, Sharding, Queue, and Event Diff subsystems
    this.metrics = new MetricsRegistry();
    this.sharding = new ShardIPC(this);
    this.queue = new MassActionQueue();
    this.diffEngine = new EventDiffEngine(this);
    this.auditLogs = new AuditLogMatcher();
    this.webhooks = new WebhookManager(this);
    this.errors = new ErrorBoundary();
    this.presenceManager = new PresenceManager(this, options.presenceManager);
    this.diffEngine.attach(this);

    if (options.emojis) {
      configureEmojis(options.emojis);
    }

    this.ownerIds = new Set(this.config.bot.ownerIds ?? []);
    this.autoDeployConfig = this.config.commands.autoDeploy;
    this.prefixOption = options.prefix;
    this.mentionPrefixEnabled = options.mentionPrefix ?? true;

    this.setupInteractionDispatcher();
  }

  isOwner(userId: string): boolean {
    return this.ownerIds.has(userId);
  }

  /**
   * Resolve active prefix(es) for an incoming Discord message (supports static, array,
   * dynamic async resolvers, and optional bot mention prefix).
   */
  async resolvePrefixes(message: Message): Promise<string[]> {
    let raw: string | string[];
    if (typeof this.prefixOption === 'function') {
      raw = await this.prefixOption(message, this);
    } else if (this.prefixOption !== undefined) {
      raw = this.prefixOption;
    } else {
      raw = this.config.bot.prefix ?? '!';
    }

    const prefixes = Array.isArray(raw) ? [...raw] : [raw];
    if (this.mentionPrefixEnabled && this.user?.id) {
      prefixes.push(`<@${this.user.id}>`, `<@!${this.user.id}>`);
    }
    return prefixes.filter(Boolean);
  }

  private setupInteractionDispatcher(): void {
    this.on('interactionCreate', async (interaction: Interaction) => {
      try {
        if (interaction.isChatInputCommand()) {
          await this.commands.handleInteraction(interaction);
        } else if (interaction.isContextMenuCommand()) {
          await this.commands.handleContextMenu(interaction);
        } else if (interaction.isAutocomplete()) {
          await this.commands.handleAutocomplete(interaction);
        } else if (interaction.isButton()) {
          await this.components.handleButton(interaction);
        } else if (interaction.isAnySelectMenu()) {
          await this.components.handleSelectMenu(interaction);
        } else if (interaction.isModalSubmit()) {
          await this.components.handleModal(interaction);
        }
      } catch (err) {
        this.logger.error('Unhandled interaction error:', err);
      }
    });

    // Prefix / text command dispatcher (zero overhead if no prefix commands are registered)
    this.on('messageCreate', async (message: Message) => {
      try {
        await this.commands.handleMessage(message);
      } catch (err) {
        this.logger.error('Unhandled prefix command error:', err);
      }
    });

    // Auto-connect music nodes when bot is ready
    this.once('ready', () => {
      if (this.music.nodes.size > 0) {
        this.logger.info(`[Music] Connecting to ${this.music.nodes.size} voice server nodes...`);
        this.music.connectAll();
      }
    });
  }

  /**
   * Start the bot:
   * 1. Connects to database (SQLite / PostgreSQL / MySQL / MongoDB)
   * 2. Logs in to Discord
   * 3. Connects to Lavalink / NodeLink voice nodes (if configured)
   * 4. Optionally syncs slash commands (only if changed, skipping duplicates)
   */
  async start(token?: string): Promise<string> {
    const botToken = token ?? this.config.bot.token ?? process.env.DISCORD_TOKEN;
    if (!botToken) {
      throw new Error(
        'Bot token not provided! Pass it to client.start(token), specify in config.bot.token, or set DISCORD_TOKEN in .env.',
      );
    }

    if (this.database.isMultiDatabase) {
      const summary = Object.entries(this.database.getDrivers())
        .map(([name, driver]) => `${name}: ${driver}`)
        .join(', ');
      this.logger.info(`Connecting to databases (${summary})...`);
    } else {
      this.logger.info(`Connecting to database (${this.database.driver})...`);
    }
    await this.database.connect();
    this.logger.info(`Database connected successfully!`);

    await this.cache.connect();
    if (this.cache.usingFallback) {
      this.logger.warn(
        '[Cache] Redis is configured but unavailable (is "ioredis" installed and the server reachable?). Falling back to in-memory cache.',
      );
    }

    this.logger.info('Logging in to Discord...');
    const loggedInToken = await this.login(botToken);
    this.logger.info(`Logged in as ${this.user?.tag ?? 'Bot'}`);

    if (this.autoDeployConfig) {
      const guildId = typeof this.autoDeployConfig === 'string' ? this.autoDeployConfig : undefined;
      await this.commands.deploy(guildId);
    }

    this.setupGracefulShutdown();
    return loggedInToken;
  }

  /**
   * Deploy/sync registered slash commands with Discord.
   * Automatically compares with already registered commands on Discord to avoid duplicate API calls.
   */
  async deployCommands(guildId?: string, options?: DeployOptions): Promise<DeployResult> {
    return this.commands.deploy(guildId, options);
  }

  /**
   * Register a global error boundary handler for unhandled errors across commands,
   * prefix commands, components, and events. Return `true` to suppress the default error reply.
   */
  onError(handler: GlobalErrorHandler): () => void {
    return this.errors.addHandler(handler);
  }

  /**
   * Internal/public helper to dispatch an error through the global ErrorBoundary.
   */
  async handleError(
    error: unknown,
    source: ErrorSource,
    details?: { name?: string; ctx?: any },
  ): Promise<boolean> {
    return this.errors.dispatch({
      error,
      source,
      name: details?.name,
      ctx: details?.ctx,
      client: this,
    });
  }

  /**
   * Update customizable framework emojis (embeds, paginator, confirm buttons) at runtime.
   */
  setEmojis(overrides: Partial<FrameworkEmojis>): FrameworkEmojis {
    return configureEmojis(overrides);
  }

  /**
   * Get the currently active framework emojis.
   */
  getEmojis(): FrameworkEmojis {
    return getFrameworkEmojis();
  }

  /**
   * Register one or more global middleware guards.
   * Runs before every interaction (commands, context menus, etc.).
   */
  use(...guards: Guard[]): this {
    this.guards.use(...guards);
    return this;
  }

  /**
   * Automatically load commands, events, and components from filesystem directories.
   */
  async loadModules(options: ModuleLoaderOptions): Promise<LoadResult> {
    return this.loader.load(options);
  }

  /**
   * Clears slash commands for a guild or globally.
   */
  async clearCommands(guildId?: string): Promise<void> {
    await this.commands.clear(guildId);
  }

  /**
   * Gracefully stops the bot, leaves voice channels, stops file watchers, and disconnects from database.
   */
  async stop(): Promise<void> {
    this.logger.info('Shutting down bot...');
    this.presenceManager.stopRotation();
    this.queue.clear();
    this.tasks.stopAll();
    await this.health.closeHttpServer();
    await this.cache.disconnect();
    this.loader.stopWatching();
    this.music.disconnectAll();
    this.destroy();
    if (this.database.getConnectionsInfo().some((c) => c.connected)) {
      await this.database.disconnect();
      this.logger.info('Database disconnected.');
    }
  }

  private setupGracefulShutdown(): void {
    const handleSignal = async (signal: string) => {
      this.logger.warn(`Received ${signal}. Gracefully stopping...`);
      await this.stop();
      process.exit(0);
    };

    process.once('SIGINT', () => handleSignal('SIGINT'));
    process.once('SIGTERM', () => handleSignal('SIGTERM'));
  }
}
