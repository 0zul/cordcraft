import {
  type AnySelectMenuInteraction,
  type Attachment,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  type InteractionResponse,
  type Message,
  type MessagePayload,
  type MessageReplyOptions,
  type ModalBuilder,
  type ModalSubmitInteraction,
  type Role,
  type TextBasedChannel,
  type User,
  type EmbedBuilder,
  type UserContextMenuCommandInteraction,
  type MessageContextMenuCommandInteraction,
} from 'discord.js';
import type { BotClient } from './BotClient.js';
import type { DatabaseManager } from '../database/DatabaseManager.js';
import type { Identifiable, KeyValueStore, Repository } from '../database/types.js';
import { CustomEmbed } from '../helpers/Embeds.js';
import { createPaginator, type PaginationOptions } from '../helpers/Paginator.js';
import {
  createConfirmPrompt,
  showAndAwaitModal,
  type AskModalOptions,
  type ConfirmOptions,
} from '../helpers/Prompts.js';
import type { InterpolationParams } from '../i18n/types.js';

export class CommandContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: ChatInputCommandInteraction,
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  get guildId(): string | null {
    return this.interaction.guildId;
  }

  get channel(): TextBasedChannel | null {
    return this.interaction.channel;
  }

  get channelId(): string {
    return this.interaction.channelId;
  }

  // --- Subcommand Helpers ---
  get subcommand(): string | null {
    return this.interaction.options?.getSubcommand?.(false) ?? null;
  }

  get subcommandGroup(): string | null {
    return this.interaction.options?.getSubcommandGroup?.(false) ?? null;
  }

  isSubcommand(name: string, group?: string): boolean {
    if (group && this.subcommandGroup !== group) return false;
    return this.subcommand === name;
  }

  // --- Option Getters ---
  getString(name: string, required?: true): string;
  getString(name: string, required: false): string | null;
  getString(name: string, required = false): string | null {
    return this.interaction.options.getString(name, required);
  }

  getInteger(name: string, required?: true): number;
  getInteger(name: string, required: false): number | null;
  getInteger(name: string, required = false): number | null {
    return this.interaction.options.getInteger(name, required);
  }

  getNumber(name: string, required?: true): number;
  getNumber(name: string, required: false): number | null;
  getNumber(name: string, required = false): number | null {
    return this.interaction.options.getNumber(name, required);
  }

  getBoolean(name: string, required?: true): boolean;
  getBoolean(name: string, required: false): boolean | null;
  getBoolean(name: string, required = false): boolean | null {
    return this.interaction.options.getBoolean(name, required);
  }

  getUser(name: string, required?: true): User;
  getUser(name: string, required: false): User | null;
  getUser(name: string, required = false): User | null {
    return this.interaction.options.getUser(name, required);
  }

  getMember(name: string): GuildMember | null {
    return (this.interaction.options.getMember(name) as GuildMember | null) ?? null;
  }

  getChannel(name: string, required?: true): GuildBasedChannel;
  getChannel(name: string, required: false): GuildBasedChannel | null;
  getChannel(name: string, required = false): GuildBasedChannel | null {
    return this.interaction.options.getChannel(name, required) as GuildBasedChannel | null;
  }

  getRole(name: string, required?: true): Role;
  getRole(name: string, required: false): Role | null;
  getRole(name: string, required = false): Role | null {
    return this.interaction.options.getRole(name, required) as Role | null;
  }

  getAttachment(name: string, required?: true): Attachment;
  getAttachment(name: string, required: false): Attachment | null;
  getAttachment(name: string, required = false): Attachment | null {
    return this.interaction.options.getAttachment(name, required);
  }

  // --- Response Helpers ---
  async reply(
    options: string | MessagePayload | InteractionReplyOptions,
  ): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async editReply(
    options: string | MessagePayload | InteractionEditReplyOptions,
  ): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    return this.interaction.editReply(options);
  }

  async followUp(
    options: string | MessagePayload | InteractionReplyOptions,
  ): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async paginate(pages: EmbedBuilder[], options?: PaginationOptions): Promise<Message | undefined> {
    return createPaginator(this.interaction, pages, options);
  }

  /**
   * Show a Confirm / Cancel button prompt and resolve to `true` (confirmed) or `false` (cancelled / timed out).
   */
  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  /**
   * Show a modal and await the user's submission, returning a wrapped `ModalContext` or `null` on timeout.
   */
  async askModal(
    modalOrOptions: ModalBuilder | AskModalOptions,
    timeoutMs?: number,
  ): Promise<ModalContext | null> {
    const submitted = await showAndAwaitModal(this.interaction, modalOrOptions, timeoutMs);
    return submitted ? new ModalContext(this.client, submitted) : null;
  }

  // --- Database Shortcuts ---
  getRepository<T extends Identifiable, IdType = string | number>(
    name: string,
    connectionName?: string,
  ): Repository<T, IdType> {
    return this.client.database.getRepository<T, IdType>(name, connectionName);
  }

  getKeyValueStore<V = unknown>(
    namespace: string,
    connectionName?: string,
  ): KeyValueStore<V> {
    return this.client.database.getKeyValueStore<V>(namespace, connectionName);
  }

  // --- Music Shortcuts ---
  get music() {
    return this.client.music;
  }

  get player() {
    return this.guildId ? this.client.music.getPlayer(this.guildId) : undefined;
  }

  // --- Internationalization (i18n) ---
  t(key: string, params?: InterpolationParams, locale?: string): string {
    const targetLocale = locale ?? this.client.i18n.resolveLocale(this);
    return this.client.i18n.translate(targetLocale, key, params);
  }
}

export class ButtonContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: ButtonInteraction,
    public readonly params: Record<string, string> = {},
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferUpdate(): Promise<InteractionResponse> {
    return this.interaction.deferUpdate();
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }
}

export class SelectMenuContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: AnySelectMenuInteraction,
    public readonly params: Record<string, string> = {},
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get values(): string[] {
    return this.interaction.values;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferUpdate(): Promise<InteractionResponse> {
    return this.interaction.deferUpdate();
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }
}

export class ModalContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: ModalSubmitInteraction,
    public readonly params: Record<string, string> = {},
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  getText(customId: string): string {
    return this.interaction.fields.getTextInputValue(customId);
  }

  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }
}

export class AutocompleteContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: AutocompleteInteraction,
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get focusedOption() {
    return this.interaction.options.getFocused(true);
  }

  async respond(choices: { name: string; value: string | number }[]): Promise<void> {
    return this.interaction.respond(choices);
  }
}

export class UserCommandContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: UserContextMenuCommandInteraction,
  ) {}

  get targetUser(): User {
    return this.interaction.targetUser;
  }

  get targetMember(): GuildMember | null {
    return (this.interaction.targetMember as GuildMember | null) ?? null;
  }

  get targetId(): string {
    return this.interaction.targetId;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  get guildId(): string | null {
    return this.interaction.guildId;
  }

  get channel(): TextBasedChannel | null {
    return this.interaction.channel;
  }

  get channelId(): string {
    return this.interaction.channelId;
  }

  // --- Response Helpers ---
  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  async askModal(
    modalOrOptions: ModalBuilder | AskModalOptions,
    timeoutMs?: number,
  ): Promise<ModalContext | null> {
    const submitted = await showAndAwaitModal(this.interaction, modalOrOptions, timeoutMs);
    return submitted ? new ModalContext(this.client, submitted) : null;
  }

  // --- Database Shortcuts ---
  get db(): DatabaseManager {
    return this.client.database;
  }

  getRepository<T extends Identifiable, IdType = string | number>(
    name: string,
    connectionName?: string,
  ): Repository<T, IdType> {
    return this.client.database.getRepository<T, IdType>(name, connectionName);
  }

  getKeyValueStore<V = unknown>(
    namespace: string,
    connectionName?: string,
  ): KeyValueStore<V> {
    return this.client.database.getKeyValueStore<V>(namespace, connectionName);
  }

  // --- Music Shortcuts ---
  get music() {
    return this.client.music;
  }

  get player() {
    return this.guildId ? this.client.music.getPlayer(this.guildId) : undefined;
  }

  // --- Internationalization (i18n) ---
  t(key: string, params?: InterpolationParams, locale?: string): string {
    const targetLocale = locale ?? this.client.i18n.resolveLocale(this);
    return this.client.i18n.translate(targetLocale, key, params);
  }
}

export class MessageCommandContext {
  constructor(
    public readonly client: BotClient,
    public readonly interaction: MessageContextMenuCommandInteraction,
  ) {}

  get targetMessage(): Message {
    return this.interaction.targetMessage;
  }

  get targetId(): string {
    return this.interaction.targetId;
  }

  get user(): User {
    return this.interaction.user;
  }

  get member(): GuildMember | null {
    return (this.interaction.member as GuildMember | null) ?? null;
  }

  get guild(): Guild | null {
    return this.interaction.guild;
  }

  get guildId(): string | null {
    return this.interaction.guildId;
  }

  get channel(): TextBasedChannel | null {
    return this.interaction.channel;
  }

  get channelId(): string {
    return this.interaction.channelId;
  }

  // --- Response Helpers ---
  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return this.interaction.deferReply({ ephemeral });
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    if (this.interaction.deferred || this.interaction.replied) {
      return this.interaction.editReply({ embeds: [embed] });
    }
    return this.interaction.reply({ embeds: [embed], ephemeral });
  }

  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  async askModal(
    modalOrOptions: ModalBuilder | AskModalOptions,
    timeoutMs?: number,
  ): Promise<ModalContext | null> {
    const submitted = await showAndAwaitModal(this.interaction, modalOrOptions, timeoutMs);
    return submitted ? new ModalContext(this.client, submitted) : null;
  }

  // --- Database Shortcuts ---
  get db(): DatabaseManager {
    return this.client.database;
  }

  getRepository<T extends Identifiable, IdType = string | number>(
    name: string,
    connectionName?: string,
  ): Repository<T, IdType> {
    return this.client.database.getRepository<T, IdType>(name, connectionName);
  }

  getKeyValueStore<V = unknown>(
    namespace: string,
    connectionName?: string,
  ): KeyValueStore<V> {
    return this.client.database.getKeyValueStore<V>(namespace, connectionName);
  }

  // --- Music Shortcuts ---
  get music() {
    return this.client.music;
  }

  get player() {
    return this.guildId ? this.client.music.getPlayer(this.guildId) : undefined;
  }

  // --- Internationalization (i18n) ---
  t(key: string, params?: InterpolationParams, locale?: string): string {
    const targetLocale = locale ?? this.client.i18n.resolveLocale(this);
    return this.client.i18n.translate(targetLocale, key, params);
  }
}


export class PrefixCommandContext {
  constructor(
    public readonly client: BotClient,
    public readonly message: Message,
    public readonly args: string[],
    public readonly rawArgs: string,
    public readonly prefix: string,
    public readonly commandName: string,
  ) {}

  get db(): DatabaseManager {
    return this.client.database;
  }

  get user(): User {
    return this.message.author;
  }

  get member(): GuildMember | null {
    return this.message.member ?? null;
  }

  get guild(): Guild | null {
    return this.message.guild;
  }

  get guildId(): string | null {
    return this.message.guildId;
  }

  get channel(): TextBasedChannel {
    return this.message.channel;
  }

  get channelId(): string {
    return this.message.channelId;
  }

  // --- Argument Helpers ---
  getArg(index: number): string | undefined {
    return this.args[index];
  }

  getNumberArg(index: number): number | null {
    const raw = this.args[index];
    if (raw === undefined) return null;
    const parsed = Number(raw);
    return Number.isNaN(parsed) ? null : parsed;
  }

  getMentionedUser(index = 0): User | null {
    return Array.from(this.message.mentions.users.values())[index] ?? null;
  }

  getMentionedMember(index = 0): GuildMember | null {
    return Array.from(this.message.mentions.members?.values() ?? [])[index] ?? null;
  }

  getMentionedRole(index = 0): Role | null {
    return Array.from(this.message.mentions.roles.values())[index] ?? null;
  }

  getMentionedChannel(index = 0): GuildBasedChannel | null {
    return (Array.from(this.message.mentions.channels.values())[index] as GuildBasedChannel | undefined) ?? null;
  }

  // --- Response Helpers ---
  async reply(options: string | MessagePayload | MessageReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.message.reply({ content: options });
    }
    return this.message.reply(options);
  }

  async replySuccess(title: string, description?: string): Promise<Message> {
    return this.message.reply({ embeds: [CustomEmbed.success(title, description)] });
  }

  async replyError(title: string, description?: string): Promise<Message> {
    return this.message.reply({ embeds: [CustomEmbed.error(title, description)] });
  }

  async replyWarning(title: string, description?: string): Promise<Message> {
    return this.message.reply({ embeds: [CustomEmbed.warning(title, description)] });
  }

  async replyInfo(title: string, description?: string): Promise<Message> {
    return this.message.reply({ embeds: [CustomEmbed.info(title, description)] });
  }

  async react(emoji: string): Promise<void> {
    await this.message.react(emoji);
  }

  // --- Database Shortcuts ---
  getRepository<T extends Identifiable, IdType = string | number>(
    name: string,
    connectionName?: string,
  ): Repository<T, IdType> {
    return this.client.database.getRepository<T, IdType>(name, connectionName);
  }

  getKeyValueStore<V = unknown>(
    namespace: string,
    connectionName?: string,
  ): KeyValueStore<V> {
    return this.client.database.getKeyValueStore<V>(namespace, connectionName);
  }

  // --- Music Shortcuts ---
  get music() {
    return this.client.music;
  }

  get player() {
    return this.guildId ? this.client.music.getPlayer(this.guildId) : undefined;
  }

  // --- Internationalization (i18n) ---
  t(key: string, params?: InterpolationParams, locale?: string): string {
    const targetLocale = locale ?? this.client.i18n.resolveLocale(this);
    return this.client.i18n.translate(targetLocale, key, params);
  }
}
