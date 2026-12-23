// Core & Client
export * from './core/index.js';

// Configuration & Environment Variables
export * from './config/index.js';

// Audio & Voice Engine (Lavalink & NodeLink)
export * from './music/index.js';

// Database Abstraction & Multi-Database Adapters (MongoDB, PostgreSQL, MySQL, SQLite)
export * from './database/index.js';

// Commands & Registration
export * from './commands/index.js';

// Events
export * from './events/index.js';

// Interactive Components (Buttons, Select Menus, Modals)
export * from './components/index.js';

// Helpers (Embeds, Paginator)
export * from './helpers/index.js';

// Utilities (Logger)
export * from './utils/index.js';

// Middleware & Precondition Guards
export * from './guards/index.js';

// Module Loader & Hot-Reloading
export * from './loader/index.js';

// Caching & Redis Key Store
export * from './cache/index.js';

// Background Task & Cron Scheduler
export * from './tasks/index.js';

// Internationalization (i18n)
export * from './i18n/index.js';

// Health Check & Diagnostic Probes
export * from './health/index.js';

// Observability & Prometheus Metrics
export * from './metrics/index.js';

// Sharding & Cross-Process IPC
export * from './sharding/index.js';

// Discord Mass-Action Queue
export * from './queue/index.js';

// Fluent UI DSL & Inline Component Handlers
export * from './ui/index.js';

// External Webhook Ingestion Receiver
export * from './webhooks/index.js';

// Bot Presence & Status Rotation Manager
export * from './presence/index.js';

// Testing & Mocking Utilities
export * from './testing/index.js';

// Re-export common discord.js essentials for developer convenience
export {
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  PermissionsBitField,
  ActivityType,
  PresenceUpdateStatus,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  MessageFlags,
  Events,
  AuditLogEvent,
  Locale,
  RESTJSONErrorCodes,
  ButtonStyle,
  ComponentType,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  EmbedBuilder,
  AttachmentBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  MentionableSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  ThumbnailSize,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  LabelBuilder,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  OverflowMenuBuilder,
  OverflowMenuGroupBuilder,
  MenuActionItemBuilder,
  MenuActionItemStyle,
  ColorPickerBuilder,
  SlashCommandBuilder,
  ContextMenuCommandBuilder,
  WebhookClient,
  Collection,
  Colors,
  TimestampStyles,
  time,
  userMention,
  channelMention,
  roleMention,
  formatEmoji,
  escapeMarkdown,
  cleanContent,
  resolveColor,
} from 'discord.js';

export type {
  Guild,
  GuildMember,
  User,
  Role,
  Message,
  TextChannel,
  VoiceChannel,
  ThreadChannel,
  GuildChannel,
  GuildBasedChannel,
  CategoryChannel,
  DMChannel,
  Interaction,
  ChatInputCommandInteraction,
  ButtonInteraction,
  AnySelectMenuInteraction,
  StringSelectMenuInteraction,
  UserSelectMenuInteraction,
  RoleSelectMenuInteraction,
  ChannelSelectMenuInteraction,
  MentionableSelectMenuInteraction,
  ModalSubmitInteraction,
  AutocompleteInteraction,
  ColorResolvable,
  PermissionResolvable,
  PresenceData,
  PresenceStatusData,
  EmbedData,
  APIEmbed,
  InteractionReplyOptions,
  MessageCreateOptions,
  MessageEditOptions,
  Snowflake,
  TopLevelComponentData,
  MessageActionRowComponentBuilder,
  AnyComponentV2,
  APIContainerComponent,
  APISectionComponent,
  APITextDisplayComponent,
  APIThumbnailComponent,
  APISeparatorComponent,
  APIMediaGalleryComponent,
  APIFileComponent,
  APICollapsibleComponent,
  APICollapsibleItem,
  APIOverflowMenuComponent,
  APIOverflowMenuGroup,
} from 'discord.js';
