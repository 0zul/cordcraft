import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type { ButtonDefinition, SelectMenuDefinition } from '../components/types.js';
import type { InlineButtonOptions, InlineSelectMenuOptions } from './types.js';
import { resolveButtonEmoji } from '../helpers/Emojis.js';

let inlineCounter = 0;
function generateInlineCustomId(prefix: string): string {
  inlineCounter = (inlineCounter + 1) % 1_000_000;
  return `__cc_${prefix}_${Date.now()}_${inlineCounter}__`;
}

export class InlineButton {
  /**
   * Build a Discord ButtonBuilder and automatically register an inline interaction handler if provided.
   */
  static build(client: BotClient, options: InlineButtonOptions): ButtonBuilder {
    const builder = new ButtonBuilder();

    if (options.disabled !== undefined) builder.setDisabled(options.disabled);

    if (options.skuId) {
      builder.setStyle(ButtonStyle.Premium);
      builder.setSKUId(options.skuId);
      return builder;
    }

    if (options.label) builder.setLabel(options.label);
    if (options.emoji) builder.setEmoji(resolveButtonEmoji(options.emoji as any));

    if (options.url) {
      builder.setStyle(ButtonStyle.Link);
      builder.setURL(options.url);
      return builder;
    }

    const style = options.style ?? ButtonStyle.Primary;
    builder.setStyle(style);

    const customId = options.customId ?? generateInlineCustomId('btn');
    builder.setCustomId(customId);

    if (options.onClick) {
      const maxUses = options.maxUses ?? 1;
      const ttlMs = options.ttlMs ?? 10 * 60 * 1000; // 10 minutes default TTL
      let uses = 0;

      const def: ButtonDefinition = {
        customId,
        run: async (ctx) => {
          if (options.authorIdOnly && ctx.user.id !== options.authorIdOnly) {
            await ctx.replyError('Unauthorized', 'You cannot interact with this button.');
            return;
          }

          uses++;
          await options.onClick!(ctx);

          if (maxUses > 0 && uses >= maxUses) {
            client.components.unregister(def);
            if (timer) clearTimeout(timer);
          }
        },
      };

      const timer = ttlMs > 0 ? setTimeout(() => {
        client.components.unregister(def);
      }, ttlMs) : undefined;

      client.components.registerButton(def);
    }

    return builder;
  }

  // --- Convenience Shortcuts ---

  static primary(
    client: BotClient,
    label: string,
    onClick?: InlineButtonOptions['onClick'],
    extra?: Omit<InlineButtonOptions, 'label' | 'style' | 'onClick'>
  ): ButtonBuilder {
    return InlineButton.build(client, { ...extra, label, style: ButtonStyle.Primary, onClick });
  }

  static secondary(
    client: BotClient,
    label: string,
    onClick?: InlineButtonOptions['onClick'],
    extra?: Omit<InlineButtonOptions, 'label' | 'style' | 'onClick'>
  ): ButtonBuilder {
    return InlineButton.build(client, { ...extra, label, style: ButtonStyle.Secondary, onClick });
  }

  static success(
    client: BotClient,
    label: string,
    onClick?: InlineButtonOptions['onClick'],
    extra?: Omit<InlineButtonOptions, 'label' | 'style' | 'onClick'>
  ): ButtonBuilder {
    return InlineButton.build(client, { ...extra, label, style: ButtonStyle.Success, onClick });
  }

  static danger(
    client: BotClient,
    label: string,
    onClick?: InlineButtonOptions['onClick'],
    extra?: Omit<InlineButtonOptions, 'label' | 'style' | 'onClick'>
  ): ButtonBuilder {
    return InlineButton.build(client, { ...extra, label, style: ButtonStyle.Danger, onClick });
  }

  static link(url: string, label: string, extra?: Omit<InlineButtonOptions, 'url' | 'label' | 'style'>): ButtonBuilder {
    return InlineButton.build({} as any, { ...extra, url, label, style: ButtonStyle.Link });
  }

  static premium(skuId: string, extra?: Pick<InlineButtonOptions, 'disabled'>): ButtonBuilder {
    return InlineButton.build({} as any, { ...extra, skuId, style: ButtonStyle.Premium });
  }
}

export class InlineSelectMenu {
  /**
   * Build a Discord StringSelectMenuBuilder and automatically register an inline interaction handler if provided.
   */
  static build(client: BotClient, options: InlineSelectMenuOptions): StringSelectMenuBuilder {
    const builder = new StringSelectMenuBuilder();

    const customId = options.customId ?? generateInlineCustomId('sel');
    builder.setCustomId(customId);

    if (options.placeholder) builder.setPlaceholder(options.placeholder);
    if (options.minValues !== undefined) builder.setMinValues(options.minValues);
    if (options.maxValues !== undefined) builder.setMaxValues(options.maxValues);
    if (options.disabled !== undefined) builder.setDisabled(options.disabled);
    if (options.options) builder.setOptions(options.options);

    if (options.onSelect) {
      const maxUses = options.maxUses ?? 1;
      const ttlMs = options.ttlMs ?? 10 * 60 * 1000;
      let uses = 0;

      const def: SelectMenuDefinition = {
        customId,
        run: async (ctx) => {
          if (options.authorIdOnly && ctx.user.id !== options.authorIdOnly) {
            await ctx.replyError('Unauthorized', 'You cannot interact with this menu.');
            return;
          }

          uses++;
          await options.onSelect!(ctx);

          if (maxUses > 0 && uses >= maxUses) {
            client.components.unregister(def);
            if (timer) clearTimeout(timer);
          }
        },
      };

      const timer = ttlMs > 0 ? setTimeout(() => {
        client.components.unregister(def);
      }, ttlMs) : undefined;

      client.components.registerSelectMenu(def);
    }

    return builder;
  }
}

export class InlineActionRow {
  /**
   * Helper to construct an ActionRow with inline buttons.
   */
  static buttons(
    client: BotClient,
    ...buttons: (ButtonBuilder | InlineButtonOptions)[]
  ): ActionRowBuilder<ButtonBuilder> {
    const builtButtons = buttons.map((b) =>
      b instanceof ButtonBuilder ? b : InlineButton.build(client, b)
    );
    return new ActionRowBuilder<ButtonBuilder>().addComponents(builtButtons);
  }

  /**
   * Helper to construct an ActionRow with an inline select menu.
   */
  static select(
    client: BotClient,
    select: StringSelectMenuBuilder | InlineSelectMenuOptions
  ): ActionRowBuilder<StringSelectMenuBuilder> {
    const builtSelect =
      select instanceof StringSelectMenuBuilder
        ? select
        : InlineSelectMenu.build(client, select);
    return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(builtSelect);
  }
}
