import {
  ActionRowBuilder,
  ButtonBuilder,
  ChannelSelectMenuBuilder,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MentionableSelectMenuBuilder,
  RoleSelectMenuBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  UserSelectMenuBuilder,
  resolveColor,
  type APIContainerComponent,
  type ColorResolvable,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import { InlineButton, InlineSelectMenu } from './InlineComponents.js';
import type { InlineButtonOptions, InlineSelectMenuOptions } from './types.js';

export type AnySelectMenuBuilder =
  | StringSelectMenuBuilder
  | UserSelectMenuBuilder
  | RoleSelectMenuBuilder
  | ChannelSelectMenuBuilder
  | MentionableSelectMenuBuilder;

export interface HeaderSectionAccessory {
  /** URL for a ThumbnailBuilder accessory */
  thumbnailUrl?: string;
  /** Optional alt-text description for the thumbnail */
  thumbnailDescription?: string;
  /** Whether the thumbnail should be blurred as a spoiler */
  thumbnailSpoiler?: boolean;
  /** ButtonBuilder or InlineButtonOptions (auto-registers with ComponentManager if `client` was provided) */
  button?: ButtonBuilder | InlineButtonOptions;
}

export interface MediaGalleryItemInput {
  url: string;
  description?: string;
  spoiler?: boolean;
}

export interface V2ValidationResult {
  valid: boolean;
  componentCount: number;
  textLength: number;
  warnings: string[];
}

export const DISCORD_V2_MAX_COMPONENTS = 40;
export const DISCORD_V2_MAX_TEXT_LENGTH = 4000;

/**
 * Recursively count total components and total TextDisplay characters in a serialized V2 payload.
 */
export function inspectV2Payload(node: any): { componentCount: number; textLength: number } {
  if (!node || typeof node !== 'object') {
    return { componentCount: 0, textLength: 0 };
  }

  let json: any;
  if (typeof node.toJSON === 'function') {
    try {
      json = node.toJSON();
    } catch {
      json = node.data ?? node;
    }
  } else {
    json = node;
  }
  let componentCount = 1;
  let textLength = 0;

  // ComponentType.TextDisplay === 10
  if (json.type === 10 && typeof json.content === 'string') {
    textLength += json.content.length;
  }

  const children = Array.isArray(json.components)
    ? json.components
    : Array.isArray(node.components)
      ? node.components
      : [];
  for (const child of children) {
    const sub = inspectV2Payload(child);
    componentCount += sub.componentCount;
    textLength += sub.textLength;
  }

  if (json.accessory && typeof json.accessory === 'object') {
    const sub = inspectV2Payload(json.accessory);
    componentCount += sub.componentCount;
    textLength += sub.textLength;
  }

  if (Array.isArray(json.items)) {
    // MediaGallery items count toward component tree
    componentCount += json.items.length;
  }

  return { componentCount, textLength };
}

/**
 * Fluent wrapper over Discord's `ContainerBuilder` (Components V2) with optional
 * `InlineButton` / `InlineSelectMenu` auto-registration and dev-time limit validation.
 *
 * @example
 * ```ts
 * const card = new SmartContainer(client)
 *   .setAccentColor(0xF4C44E)
 *   .addHeaderSection(
 *     '### ⚙️ Temp Voice Panel\nControl your room using the menus below.',
 *     { thumbnailUrl: client.user.displayAvatarURL() },
 *   )
 *   .addDivider()
 *   .addText('**Channel Settings**')
 *   .addSelectRow(settingsSelect)
 *   .addDivider()
 *   .addButtonRow(loadBtn, claimBtn, transferBtn);
 *
 * await ctx.replyV2([card]);
 * ```
 */
export class SmartContainer {
  private readonly container = new ContainerBuilder();
  private warnedLimits = false;

  constructor(private readonly client?: BotClient) {}

  /**
   * Set the vertical accent bar color on the left side of the container.
   */
  setAccentColor(color: number | ColorResolvable): this {
    const resolved = typeof color === 'number' ? color : resolveColor(color);
    this.container.setAccentColor(resolved);
    return this;
  }

  /**
   * Mark the entire container as a spoiler.
   */
  setSpoiler(spoiler = true): this {
    this.container.setSpoiler(spoiler);
    return this;
  }

  /**
   * Add a Markdown `TextDisplayBuilder` block.
   */
  addText(markdown: string): this {
    this.container.addTextDisplayComponents(new TextDisplayBuilder().setContent(markdown));
    return this;
  }

  /**
   * Conditionally add a Markdown `TextDisplayBuilder` block.
   */
  addTextIf(condition: boolean, markdown: string): this {
    if (condition) {
      this.addText(markdown);
    }
    return this;
  }

  /**
   * Add a `SectionBuilder` containing 1-3 text blocks paired with a thumbnail or button accessory.
   * If no accessory is provided, gracefully falls back to plain `addText(...)` blocks
   * (Discord requires every Section to include an accessory).
   */
  addHeaderSection(
    markdown: string | string[],
    accessory?: HeaderSectionAccessory,
  ): this {
    const lines = Array.isArray(markdown) ? markdown : [markdown];

    if (!accessory || (!accessory.thumbnailUrl && !accessory.button)) {
      for (const line of lines) {
        this.addText(line);
      }
      return this;
    }

    const section = new SectionBuilder().addTextDisplayComponents(
      ...lines.map((line) => new TextDisplayBuilder().setContent(line)),
    );

    if (accessory.thumbnailUrl) {
      const thumb = new ThumbnailBuilder().setURL(accessory.thumbnailUrl);
      if (accessory.thumbnailDescription) {
        thumb.setDescription(accessory.thumbnailDescription);
      }
      if (accessory.thumbnailSpoiler !== undefined) {
        thumb.setSpoiler(accessory.thumbnailSpoiler);
      }
      section.setThumbnailAccessory(thumb);
    } else if (accessory.button) {
      const btn = this.resolveButton(accessory.button);
      section.setButtonAccessory(btn);
    }

    this.container.addSectionComponents(section);
    return this;
  }

  /**
   * Add a pre-built `SectionBuilder`.
   */
  addSection(section: SectionBuilder): this {
    this.container.addSectionComponents(section);
    return this;
  }

  /**
   * Add a visible horizontal divider (`SeparatorBuilder` with `divider: true`).
   */
  addDivider(
    spacing: SeparatorSpacingSize = SeparatorSpacingSize.Small,
    divider = true,
  ): this {
    this.container.addSeparatorComponents(
      new SeparatorBuilder().setDivider(divider).setSpacing(spacing),
    );
    return this;
  }

  /**
   * Add vertical whitespace without a visible line (`SeparatorBuilder` with `divider: false`).
   */
  addSpacer(spacing: SeparatorSpacingSize = SeparatorSpacingSize.Small): this {
    return this.addDivider(spacing, false);
  }

  /**
   * Add an `ActionRowBuilder` of up to 5 buttons.
   * Accepts `ButtonBuilder` instances or `InlineButtonOptions` (auto-registered when `client` was passed).
   */
  addButtonRow(...buttons: (ButtonBuilder | InlineButtonOptions)[]): this {
    if (buttons.length === 0) return this;
    const built = buttons.map((b) => this.resolveButton(b));
    const row = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...built);
    this.container.addActionRowComponents(row);
    return this;
  }

  /**
   * Add an `ActionRowBuilder` containing a select menu (String, User, Role, Channel, or Mentionable).
   * Accepts any discord.js select menu builder or `InlineSelectMenuOptions` (auto-registered when `client` was passed).
   */
  addSelectRow(select: AnySelectMenuBuilder | InlineSelectMenuOptions): this {
    const built = this.resolveSelect(select);
    const row = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(built);
    this.container.addActionRowComponents(row);
    return this;
  }

  /**
   * Add a pre-built `ActionRowBuilder`.
   */
  addActionRow(row: ActionRowBuilder<MessageActionRowComponentBuilder>): this {
    this.container.addActionRowComponents(row);
    return this;
  }

  /**
   * Add a `MediaGalleryBuilder` with one or more media items.
   */
  addMediaGallery(...items: (MediaGalleryItemBuilder | MediaGalleryItemInput)[]): this {
    if (items.length === 0) return this;
    const built = items.map((item) => {
      if (item instanceof MediaGalleryItemBuilder) return item;
      const builder = new MediaGalleryItemBuilder().setURL(item.url);
      if (item.description) builder.setDescription(item.description);
      if (item.spoiler !== undefined) builder.setSpoiler(item.spoiler);
      return builder;
    });
    this.container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(...built),
    );
    return this;
  }

  /**
   * Add a `FileBuilder` referencing an uploaded attachment (`attachment://filename.ext`).
   */
  addFile(url: string, options?: { spoiler?: boolean }): this {
    const file = new FileBuilder().setURL(url);
    if (options?.spoiler !== undefined) {
      file.setSpoiler(options.spoiler);
    }
    this.container.addFileComponents(file);
    return this;
  }

  /**
   * Validate this container against Discord's Components V2 payload limits
   * (max 40 total nested components, max 4,000 total characters across `TextDisplayBuilder` nodes).
   */
  validate(): V2ValidationResult {
    const { componentCount, textLength } = inspectV2Payload(this.container);
    const warnings: string[] = [];

    if (componentCount > DISCORD_V2_MAX_COMPONENTS) {
      warnings.push(
        `Components V2 payload has ${componentCount} components, exceeding Discord's limit of ${DISCORD_V2_MAX_COMPONENTS}.`,
      );
    }
    if (textLength > DISCORD_V2_MAX_TEXT_LENGTH) {
      warnings.push(
        `Components V2 payload has ${textLength} TextDisplay characters, exceeding Discord's limit of ${DISCORD_V2_MAX_TEXT_LENGTH}.`,
      );
    }

    return {
      valid: warnings.length === 0,
      componentCount,
      textLength,
      warnings,
    };
  }

  private warnIfInvalid(): void {
    if (this.warnedLimits) return;
    const result = this.validate();
    if (!result.valid) {
      this.warnedLimits = true;
      for (const msg of result.warnings) {
        if (this.client?.logger) {
          this.client.logger.warn(`[SmartContainer] ${msg}`);
        } else {
          console.warn(`[SmartContainer] ${msg}`);
        }
      }
    }
  }

  /**
   * Return the underlying `discord.js` `ContainerBuilder`.
   */
  toContainer(): ContainerBuilder {
    this.warnIfInvalid();
    return this.container;
  }

  /**
   * Serialize directly to `APIContainerComponent` so `SmartContainer` can also be passed
   * anywhere `discord.js` accepts a `JSONEncodable` top-level component.
   */
  toJSON(): APIContainerComponent {
    this.warnIfInvalid();
    return this.container.toJSON();
  }

  private resolveButton(input: ButtonBuilder | InlineButtonOptions): ButtonBuilder {
    if (input instanceof ButtonBuilder) return input;
    if (!this.client) {
      throw new Error(
        'SmartContainer requires a BotClient instance (new SmartContainer(client)) to auto-register InlineButtonOptions. Pass a ButtonBuilder or provide `client`.',
      );
    }
    return InlineButton.build(this.client, input);
  }

  private resolveSelect(
    input: AnySelectMenuBuilder | InlineSelectMenuOptions,
  ): AnySelectMenuBuilder {
    if (
      input instanceof StringSelectMenuBuilder ||
      input instanceof UserSelectMenuBuilder ||
      input instanceof RoleSelectMenuBuilder ||
      input instanceof ChannelSelectMenuBuilder ||
      input instanceof MentionableSelectMenuBuilder
    ) {
      return input;
    }
    if (!this.client) {
      throw new Error(
        'SmartContainer requires a BotClient instance (new SmartContainer(client)) to auto-register InlineSelectMenuOptions. Pass a SelectMenuBuilder or provide `client`.',
      );
    }
    return InlineSelectMenu.build(this.client, input);
  }
}
