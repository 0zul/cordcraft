import {
  Client,
  type ClientOptions,
  GatewayIntentBits,
  type Interaction,
} from 'discord.js';
import { DatabaseManager } from '../database/DatabaseManager.js';
import type { DatabaseConfig } from '../database/types.js';
import { CommandManager, type DeployOptions, type DeployResult, type DuplicatePolicy } from '../commands/CommandManager.js';
import { EventManager } from '../events/EventManager.js';
import { ComponentManager } from '../components/ComponentManager.js';
import { createLogger, type ILogger, type LoggerConfig } from '../utils/Logger.js';

export interface BotClientOptions extends Omit<ClientOptions, 'intents'> {
  /** Discord Gateway intents. Defaults to [Guilds] if omitted */
  intents?: ClientOptions['intents'];
  /** Database configuration (sqlite, postgres, mysql, or mongodb) */
  database: DatabaseConfig;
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
}

export class BotClient extends Client {
  public readonly database: DatabaseManager;
  public readonly commands: CommandManager;
  public readonly events: EventManager;
  public readonly components: ComponentManager;
  public readonly logger: ILogger;
  public readonly ownerIds: Set<string>;
  private readonly autoDeployConfig?: boolean | string;

  constructor(options: BotClientOptions) {
    const intents = options.intents ?? [GatewayIntentBits.Guilds];
    super({ ...options, intents });

    this.database = new DatabaseManager(options.database);
    this.commands = new CommandManager(this);
    if (options.duplicateCommandPolicy) {
      this.commands.setDefaultDuplicatePolicy(options.duplicateCommandPolicy);
    }

    this.events = new EventManager(this);
    this.components = new ComponentManager(this);

    // Initialize Logger (Pino by default, or custom)
    if (options.logger && typeof (options.logger as ILogger).info === 'function') {
      this.logger = options.logger as ILogger;
    } else {
      this.logger = createLogger(options.logger as LoggerConfig | undefined);
    }

    this.ownerIds = new Set(options.ownerIds ?? []);
    this.autoDeployConfig = options.autoDeployCommands;

    this.setupInteractionDispatcher();
  }

  isOwner(userId: string): boolean {
    return this.ownerIds.has(userId);
  }

  private setupInteractionDispatcher(): void {
    this.on('interactionCreate', async (interaction: Interaction) => {
      try {
        if (interaction.isChatInputCommand()) {
          await this.commands.handleInteraction(interaction);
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
  }

  /**
   * Start the bot:
   * 1. Connects to database (SQLite / PostgreSQL / MySQL / MongoDB)
   * 2. Logs in to Discord
   * 3. Optionally syncs slash commands (only if changed, skipping duplicates)
   */
  async start(token?: string): Promise<string> {
    const botToken = token ?? process.env.DISCORD_TOKEN;
    if (!botToken) {
      throw new Error(
        'Bot token not provided! Pass it to client.start(token) or set DISCORD_TOKEN environment variable.',
      );
    }

    this.logger.info(`Connecting to database (${this.database.driver})...`);
    await this.database.connect();
    this.logger.info(`Database connected successfully!`);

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
   * Clears slash commands for a guild or globally.
   */
  async clearCommands(guildId?: string): Promise<void> {
    await this.commands.clear(guildId);
  }

  /**
   * Gracefully stops the bot and disconnects from the database.
   */
  async stop(): Promise<void> {
    this.logger.info('Shutting down bot...');
    this.destroy();
    if (this.database.isConnected()) {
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
