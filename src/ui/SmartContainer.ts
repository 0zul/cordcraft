import {
  ActionRowBuilder,
  ButtonBuilder,
  ChannelSelectMenuBuilder,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MentionableSelectMenuBuilder,
  MenuActionItemBuilder,
  MenuActionItemStyle,
  OverflowMenuBuilder,
  OverflowMenuGroupBuilder,
  RoleSelectMenuBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  ThumbnailSize,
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

export interface OverflowMenuItemInput {
  label: string;
  description?: string;
  customId?: string;
  style?: MenuActionItemStyle;
  url?: string;
  emoji?: any;
  disabled?: boolean;
  onClick?: InlineButtonOptions['onClick'];
  ttlMs?: number;
  maxUses?: number;
  authorIdOnly?: string;
}

export interface OverflowMenuGroupInput {
  /** Optional group header label */
  label?: string;
  /** Menu action items shown inside this overflow menu group */
  items: (MenuActionItemBuilder | OverflowMenuItemInput)[];
}

export interface HeaderSectionAccessory {
  /** URL for a ThumbnailBuilder accessory */
  thumbnailUrl?: string;
  /** Optional alt-text description for the thumbnail */
  thumbnailDescription?: string;
  /** Whether the thumbnail should be blurred as a spoiler */
  thumbnailSpoiler?: boolean;
  /** Thumbnail size (`ThumbnailSize.Small` | `Medium` | `Large` | etc., discord.js 14.29+) */
  thumbnailSize?: ThumbnailSize;
  /** ButtonBuilder or InlineButtonOptions (auto-registers with ComponentManager if `client` was provided) */
  button?: ButtonBuilder | InlineButtonOptions;
  /** OverflowMenuBuilder or group definitions for a "..." overflow action menu (discord.js 14.29+) */
  overflowMenu?: OverflowMenuBuilder | OverflowMenuGroupInput[];
}

export interface CollapsibleItemInput {
  /** Header label displayed on the collapsible toggle */
  label: string;
  /** Optional subtitle/description */
  description?: string;
  /** Whether this collapsible item starts expanded (default: false) */
  expanded?: boolean;
  /** Markdown text block(s) inside the collapsible body */
  text?: string | string[];
  /** Optional button row inside the collapsible body */
  buttons?: (ButtonBuilder | InlineButtonOptions)[];
  /** Optional select menu row inside the collapsible body */
  select?: AnySelectMenuBuilder | InlineSelectMenuOptions;
  /** Optional builder callback for full customization of the CollapsibleItemBuilder */
  build?: (item: CollapsibleItemBuilder) => void;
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
    for (const item of json.items) {
      if (item && typeof item === 'object' && Array.isArray(item.components)) {
        // CollapsibleItem contains nested components
        const sub = inspectV2Payload(item);
        componentCount += sub.componentCount;
        textLength += sub.textLength;
      } else {
        // MediaGallery items count toward component tree
        componentCount += 1;
      }
    }
  }

  if (Array.isArray(json.groups)) {
    for (const group of json.groups) {
      const sub = inspectV2Payload(group);
      componentCount += sub.componentCount;
      textLength += sub.textLength;
    }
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

    if (
      !accessory ||
      (!accessory.thumbnailUrl && !accessory.button && !accessory.overflowMenu)
    ) {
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
      if (accessory.thumbnailSize !== undefined) {
        thumb.setSize(accessory.thumbnailSize);
      }
      section.setThumbnailAccessory(thumb);
    } else if (accessory.button) {
      const btn = this.resolveButton(accessory.button);
      section.setButtonAccessory(btn);
    } else if (accessory.overflowMenu) {
      const menu = this.resolveOverflowMenu(accessory.overflowMenu);
      section.setOverflowMenuAccessory(menu);
    }

    this.container.addSectionComponents(section);
    return this;
  }

  /**
   * Add a `CollapsibleBuilder` (expandable accordion section, discord.js 14.29+) to this container.
   */
  addCollapsible(
    ...items: (CollapsibleBuilder | CollapsibleItemBuilder | CollapsibleItemInput)[]
  ): this {
    if (items.length === 0) return this;

    // If a pre-built CollapsibleBuilder was passed directly, add it directly
    if (items.length === 1 && items[0] instanceof CollapsibleBuilder) {
      this.container.addCollapsibleComponents(items[0]);
      return this;
    }

    const builtItems: CollapsibleItemBuilder[] = [];
    for (const entry of items) {
      if (entry instanceof CollapsibleBuilder) {
        this.container.addCollapsibleComponents(entry);
        continue;
      }
      if (entry instanceof CollapsibleItemBuilder) {
        builtItems.push(entry);
        continue;
      }
      const item = new CollapsibleItemBuilder().setLabel(entry.label);
      if (entry.description) item.setDescription(entry.description);
      if (entry.expanded !== undefined) item.setExpanded(entry.expanded);

      if (entry.text) {
        const blocks = Array.isArray(entry.text) ? entry.text : [entry.text];
        item.addTextDisplayComponents(
          ...blocks.map((t) => new TextDisplayBuilder().setContent(t)),
        );
      }
      if (entry.buttons && entry.buttons.length > 0) {
        const builtBtns = entry.buttons.map((b) => this.resolveButton(b));
        item.addActionRowComponents(
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...builtBtns),
        );
      }
      if (entry.select) {
        const builtSel = this.resolveSelect(entry.select);
        item.addActionRowComponents(
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(builtSel),
        );
      }
      if (entry.build) {
        entry.build(item);
      }
      builtItems.push(item);
    }

    if (builtItems.length > 0) {
      this.container.addCollapsibleComponents(
        new CollapsibleBuilder().addItems(...builtItems),
      );
    }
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

  private resolveOverflowMenu(
    input: OverflowMenuBuilder | OverflowMenuGroupInput[],
  ): OverflowMenuBuilder {
    if (input instanceof OverflowMenuBuilder) return input;
    const groups = input.map((g) => {
      const group = new OverflowMenuGroupBuilder();
      if (g.label) group.setLabel(g.label);
      const items = g.items.map((item) => this.resolveMenuActionItem(item));
      group.addComponents(...items);
      return group;
    });
    return new OverflowMenuBuilder().addGroups(...groups);
  }

  private resolveMenuActionItem(
    input: MenuActionItemBuilder | OverflowMenuItemInput,
  ): MenuActionItemBuilder {
    if (input instanceof MenuActionItemBuilder) return input;

    const builder = new MenuActionItemBuilder().setLabel(input.label);
    if (input.description) builder.setDescription(input.description);
    if (input.emoji) builder.setEmoji(input.emoji);
    if (input.disabled !== undefined) builder.setDisabled(input.disabled);

    if (input.url) {
      builder.setStyle(MenuActionItemStyle.Link).setURL(input.url);
      return builder;
    }

    const customId = input.customId ?? `__cc_omi_${Date.now()}_${Math.floor(Math.random() * 1e6)}__`;
    builder.setStyle(input.style ?? MenuActionItemStyle.Default).setCustomId(customId);

    if (input.onClick) {
      if (!this.client) {
        throw new Error(
          'SmartContainer requires a BotClient instance (new SmartContainer(client)) to auto-register OverflowMenuItemInput.onClick handlers.',
        );
      }
      const maxUses = input.maxUses ?? 1;
      const ttlMs = input.ttlMs ?? 10 * 60 * 1000;
      let uses = 0;
      const client = this.client;

      const def = {
        type: 'button' as const,
        customId,
        run: async (ctx: any) => {
          if (input.authorIdOnly && ctx.user.id !== input.authorIdOnly) {
            await ctx.replyError('Unauthorized', 'You cannot interact with this action.');
            return;
          }
          uses++;
          await input.onClick!(ctx);
          if (maxUses > 0 && uses >= maxUses) {
            client.components.unregister(def);
            if (timer) clearTimeout(timer);
          }
        },
      };

      const timer =
        ttlMs > 0
          ? setTimeout(() => {
              client.components.unregister(def);
            }, ttlMs)
          : undefined;
      if (timer && typeof timer.unref === 'function') timer.unref();

      client.components.registerButton(def);
    }

    return builder;
  }
}
