import {
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  type AnySelectMenuInteraction,
  type Attachment,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type EmbedBuilder,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  type InteractionResponse,
  type InteractionUpdateOptions,
  type Message,
  type MessageContextMenuCommandInteraction,
  type MessagePayload,
  type MessageReplyOptions,
  type ModalBuilder,
  type ModalSubmitInteraction,
  type Role,
  type TextBasedChannel,
  type TopLevelComponentData,
  type User,
  type UserContextMenuCommandInteraction,
} from 'discord.js';
import type { BotClient } from './BotClient.js';
import type { DatabaseManager } from '../database/DatabaseManager.js';
import type { Identifiable, KeyValueStore, Repository } from '../database/types.js';
import { CustomEmbed } from '../helpers/Embeds.js';
import {
  createPaginator,
  createPaginatorV2,
  type PaginationOptions,
} from '../helpers/Paginator.js';
import {
  createConfirmPrompt,
  createConfirmPromptV2,
  showAndAwaitModal,
  type AskModalOptions,
  type ConfirmOptions,
} from '../helpers/Prompts.js';
import type { InterpolationParams } from '../i18n/types.js';

export type V2ComponentResolvable =
  | TopLevelComponentData
  | { toContainer(): ContainerBuilder }
  | { toJSON(): any };

export interface V2ReplyOptions {
  ephemeral?: boolean;
  files?: InteractionReplyOptions['files'];
  allowedMentions?: InteractionReplyOptions['allowedMentions'];
  flags?: number;
}

export interface V2EditReplyOptions {
  files?: InteractionEditReplyOptions['files'];
  allowedMentions?: InteractionEditReplyOptions['allowedMentions'];
  flags?: number;
}

export interface V2UpdateOptions {
  files?: InteractionUpdateOptions['files'];
  allowedMentions?: InteractionUpdateOptions['allowedMentions'];
  flags?: number;
}

export interface V2PrefixReplyOptions {
  files?: MessageReplyOptions['files'];
  allowedMentions?: MessageReplyOptions['allowedMentions'];
  flags?: number;
}

/**
 * Combine Discord bitwise MessageFlags cleanly (e.g. `IsComponentsV2 | Ephemeral`)
 * without using deprecated `{ ephemeral: true }`.
 */
export function buildMessageFlags(options: {
  ephemeral?: boolean;
  v2?: boolean;
  extraFlags?: number;
}): number | undefined {
  let flags = options.extraFlags ?? 0;
  if (options.v2) flags |= MessageFlags.IsComponentsV2;
  if (options.ephemeral) flags |= MessageFlags.Ephemeral;
  return flags > 0 ? flags : undefined;
}

/**
 * Normalize V2 components (unwrapping `SmartContainer` via `toContainer()` if present).
 */
export function normalizeV2Components(components: V2ComponentResolvable[]): any[] {
  return components.map((c) => {
    if (c && typeof (c as any).toContainer === 'function') {
      return (c as { toContainer(): ContainerBuilder }).toContainer();
    }
    return c;
  });
}

function hasV2Flag(flags: unknown): boolean {
  if (typeof flags === 'number') {
    return (flags & MessageFlags.IsComponentsV2) !== 0;
  }
  if (Array.isArray(flags)) {
    return flags.includes(MessageFlags.IsComponentsV2);
  }
  if (flags && typeof (flags as any).has === 'function') {
    return Boolean((flags as any).has(MessageFlags.IsComponentsV2));
  }
  return false;
}

function buildStatusV2Container(
  title: string,
  description: string | undefined,
  accentColor: number,
): ContainerBuilder {
  const text = description ? `### ${title}\n${description}` : `### ${title}`;
  return new ContainerBuilder()
    .setAccentColor(accentColor)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
}

async function sendStatusReply(
  interaction: {
    deferred: boolean;
    replied: boolean;
    message?: { flags?: any } | null;
    reply: (payload: any) => Promise<any>;
    editReply?: (payload: any) => Promise<any>;
    followUp?: (payload: any) => Promise<any>;
  },
  isV2Context: boolean,
  embed: EmbedBuilder,
  title: string,
  description: string | undefined,
  accentColor: number,
  ephemeral: boolean,
): Promise<InteractionResponse | Message> {
  const isV2 = isV2Context || hasV2Flag(interaction.message?.flags);

  if (interaction.deferred || interaction.replied) {
    if (isV2) {
      // Discord forbids sending `embeds` on a Components V2 message (API 50035).
      // Send a private ephemeral followUp so we don't corrupt the V2 message;
      // fall back to a V2 status ContainerBuilder if followUp is unavailable.
      if (typeof interaction.followUp === 'function') {
        return interaction.followUp({
          embeds: [embed],
          flags: MessageFlags.Ephemeral,
        });
      }
      if (typeof interaction.editReply === 'function') {
        return interaction.editReply({
          components: [buildStatusV2Container(title, description, accentColor)],
          flags: MessageFlags.IsComponentsV2,
        });
      }
    }
    if (typeof interaction.editReply === 'function') {
      return interaction.editReply({ embeds: [embed] });
    }
  }

  const flags = buildMessageFlags({ ephemeral });
  return interaction.reply({
    embeds: [embed],
    ...(flags !== undefined ? { flags } : {}),
  });
}

function buildV2ReplyPayload(
  components: V2ComponentResolvable[],
  options: V2ReplyOptions = {},
): InteractionReplyOptions {
  const flags = buildMessageFlags({
    v2: true,
    ephemeral: options.ephemeral,
    extraFlags: options.flags,
  })!;
  return {
    components: normalizeV2Components(components),
    flags,
    ...(options.files ? { files: options.files } : {}),
    ...(options.allowedMentions ? { allowedMentions: options.allowedMentions } : {}),
  } as InteractionReplyOptions;
}

function buildV2EditPayload(
  components: V2ComponentResolvable[],
  options: V2EditReplyOptions = {},
): InteractionEditReplyOptions {
  const flags = buildMessageFlags({
    v2: true,
    extraFlags: options.flags,
  })!;
  return {
    components: normalizeV2Components(components),
    flags,
    ...(options.files ? { files: options.files } : {}),
    ...(options.allowedMentions ? { allowedMentions: options.allowedMentions } : {}),
  } as InteractionEditReplyOptions;
}

function buildV2UpdatePayload(
  components: V2ComponentResolvable[],
  options: V2UpdateOptions = {},
): InteractionUpdateOptions {
  const flags = buildMessageFlags({
    v2: true,
    extraFlags: options.flags,
  })!;
  return {
    components: normalizeV2Components(components),
    flags,
    ...(options.files ? { files: options.files } : {}),
    ...(options.allowedMentions ? { allowedMentions: options.allowedMentions } : {}),
  } as InteractionUpdateOptions;
}

export class CommandContext {
  private isV2Message = false;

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
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(
    options: string | MessagePayload | InteractionEditReplyOptions,
  ): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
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

  /**
   * Reply with Discord Components V2 (`MessageFlags.IsComponentsV2`).
   * Automatically combines `MessageFlags.Ephemeral` when `options.ephemeral` is `true`.
   */
  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  /**
   * Edit an existing reply with Discord Components V2 (`MessageFlags.IsComponentsV2`).
   */
  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  /**
   * Send a follow-up message using Discord Components V2 (`MessageFlags.IsComponentsV2`).
   */
  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
  }

  async paginate(pages: EmbedBuilder[], options?: PaginationOptions): Promise<Message | undefined> {
    return createPaginator(this.interaction, pages, options);
  }

  /**
   * Paginate Components V2 pages (`SmartContainer` / `ContainerBuilder`) with navigation buttons.
   */
  async paginateV2(
    pages: V2ComponentResolvable[],
    options?: PaginationOptions,
  ): Promise<Message | undefined> {
    this.isV2Message = true;
    return createPaginatorV2(this.interaction, pages, options);
  }

  /**
   * Show a Confirm / Cancel button prompt and resolve to `true` (confirmed) or `false` (cancelled / timed out).
   */
  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  /**
   * Show a Components V2 Confirm / Cancel card (`ContainerBuilder`) and resolve to `true` or `false`.
   */
  async confirmV2(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    this.isV2Message = true;
    return createConfirmPromptV2(this.interaction, messageOrOptions);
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
  private isV2Message = false;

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
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferUpdate(): Promise<InteractionResponse> {
    return this.interaction.deferUpdate();
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async updateV2(
    components: V2ComponentResolvable[],
    options: V2UpdateOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.update(buildV2UpdatePayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
  }
}

export class SelectMenuContext {
  private isV2Message = false;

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
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferUpdate(): Promise<InteractionResponse> {
    return this.interaction.deferUpdate();
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async updateV2(
    components: V2ComponentResolvable[],
    options: V2UpdateOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.update(buildV2UpdatePayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
  }
}

export class ModalContext {
  private isV2Message = false;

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

  /** Get the selected color integer from a V2 `ColorPickerBuilder` modal component (discord.js 14.29+). */
  getColor(customId: string): number | null {
    return this.interaction.fields.getPickedColor(customId);
  }

  /** Get selected values from a V2 `StringSelectMenuBuilder` inside a modal `LabelBuilder`. */
  getStringSelectValues(customId: string): readonly string[] {
    return this.interaction.fields.getStringSelectValues(customId);
  }

  /** Get boolean value from a V2 `Checkbox` modal component. */
  getCheckbox(customId: string): boolean {
    return this.interaction.fields.getCheckbox(customId);
  }

  /** Get selected values from a V2 `CheckboxGroup` modal component. */
  getCheckboxGroup(customId: string): readonly string[] {
    return this.interaction.fields.getCheckboxGroup(customId);
  }

  /** Get selected value from a V2 `RadioGroup` modal component. */
  getRadioGroup(customId: string): string | null {
    return this.interaction.fields.getRadioGroup(customId);
  }

  async reply(options: string | MessagePayload | InteractionReplyOptions): Promise<InteractionResponse> {
    if (typeof options === 'string') {
      return this.interaction.reply({ content: options });
    }
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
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
  private isV2Message = false;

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
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
  }

  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  /**
   * Show a Components V2 Confirm / Cancel card (`ContainerBuilder`) and resolve to `true` or `false`.
   */
  async confirmV2(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    this.isV2Message = true;
    return createConfirmPromptV2(this.interaction, messageOrOptions);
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
  private isV2Message = false;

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
    if (hasV2Flag((options as InteractionReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.reply(options);
  }

  async deferReply(ephemeral = false): Promise<InteractionResponse> {
    return ephemeral
      ? this.interaction.deferReply({ flags: MessageFlags.Ephemeral })
      : this.interaction.deferReply();
  }

  async editReply(options: string | MessagePayload | InteractionEditReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.editReply({ content: options });
    }
    if (hasV2Flag((options as InteractionEditReplyOptions).flags)) {
      this.isV2Message = true;
    }
    return this.interaction.editReply(options);
  }

  async followUp(options: string | MessagePayload | InteractionReplyOptions): Promise<Message> {
    if (typeof options === 'string') {
      return this.interaction.followUp({ content: options });
    }
    return this.interaction.followUp(options);
  }

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<InteractionResponse> {
    this.isV2Message = true;
    return this.interaction.reply(buildV2ReplyPayload(components, options));
  }

  async editReplyV2(
    components: V2ComponentResolvable[],
    options: V2EditReplyOptions = {},
  ): Promise<Message> {
    this.isV2Message = true;
    return this.interaction.editReply(buildV2EditPayload(components, options));
  }

  async followUpV2(
    components: V2ComponentResolvable[],
    options: V2ReplyOptions = {},
  ): Promise<Message> {
    return this.interaction.followUp(buildV2ReplyPayload(components, options));
  }

  async replySuccess(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.success(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x2ecc71, ephemeral);
  }

  async replyError(title: string, description?: string, ephemeral = true): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.error(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xe74c3c, ephemeral);
  }

  async replyWarning(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.warning(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0xf39c12, ephemeral);
  }

  async replyInfo(title: string, description?: string, ephemeral = false): Promise<InteractionResponse | Message> {
    const embed = CustomEmbed.info(title, description);
    return sendStatusReply(this.interaction, this.isV2Message, embed, title, description, 0x3498db, ephemeral);
  }

  async confirm(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    return createConfirmPrompt(this.interaction, messageOrOptions);
  }

  /**
   * Show a Components V2 Confirm / Cancel card (`ContainerBuilder`) and resolve to `true` or `false`.
   */
  async confirmV2(messageOrOptions: string | ConfirmOptions): Promise<boolean> {
    this.isV2Message = true;
    return createConfirmPromptV2(this.interaction, messageOrOptions);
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

  async replyV2(
    components: V2ComponentResolvable[],
    options: V2PrefixReplyOptions = {},
  ): Promise<Message> {
    const flags = buildMessageFlags({ v2: true, extraFlags: options.flags })!;
    return this.message.reply({
      components: normalizeV2Components(components),
      flags,
      ...(options.files ? { files: options.files } : {}),
      ...(options.allowedMentions ? { allowedMentions: options.allowedMentions } : {}),
    } as MessageReplyOptions);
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
