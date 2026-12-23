import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
  type ChatInputCommandInteraction,
  type EmbedBuilder,
  type InteractionReplyOptions,
  type Message,
} from 'discord.js';
import {
  getFrameworkEmojis,
  resolveButtonEmoji,
  type EmojiInput,
} from './Emojis.js';

export interface PaginationEmojis {
  firstPage?: EmojiInput;
  prevPage?: EmojiInput;
  nextPage?: EmojiInput;
  lastPage?: EmojiInput;
}

export interface PaginationOptions {
  timeoutMs?: number;
  ephemeral?: boolean;
  authorIdOnly?: boolean;
  /** Override navigation button emojis (supports Unicode or custom `<:name:id>` emojis) */
  emojis?: PaginationEmojis;
}

function buildNavRow(
  currentPage: number,
  totalPages: number,
  emojis: { first: any; prev: any; next: any; last: any },
  disabled = false,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('page_first')
      .setEmoji(emojis.first)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled || currentPage === 0),
    new ButtonBuilder()
      .setCustomId('page_prev')
      .setEmoji(emojis.prev)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled || currentPage === 0),
    new ButtonBuilder()
      .setCustomId('page_indicator')
      .setLabel(`${currentPage + 1} / ${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId('page_next')
      .setEmoji(emojis.next)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled || currentPage === totalPages - 1),
    new ButtonBuilder()
      .setCustomId('page_last')
      .setEmoji(emojis.last)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled || currentPage === totalPages - 1),
  );
}

function resolveNavEmojis(options: PaginationOptions) {
  const defaults = getFrameworkEmojis();
  return {
    first: resolveButtonEmoji(options.emojis?.firstPage ?? defaults.firstPage),
    prev: resolveButtonEmoji(options.emojis?.prevPage ?? defaults.prevPage),
    next: resolveButtonEmoji(options.emojis?.nextPage ?? defaults.nextPage),
    last: resolveButtonEmoji(options.emojis?.lastPage ?? defaults.lastPage),
  };
}

export async function createPaginator(
  interaction: ChatInputCommandInteraction,
  pages: EmbedBuilder[],
  options: PaginationOptions = {},
): Promise<Message | undefined> {
  if (pages.length === 0) return undefined;

  const ephemeralFlags = options.ephemeral ? MessageFlags.Ephemeral : undefined;

  if (pages.length === 1) {
    if (interaction.deferred || interaction.replied) {
      return (await interaction.editReply({
        embeds: [pages[0]!],
      })) as Message;
    }
    return (await interaction.reply({
      embeds: [pages[0]!],
      ...(ephemeralFlags !== undefined ? { flags: ephemeralFlags } : {}),
      fetchReply: true,
    })) as Message;
  }

  let currentPage = 0;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const authorId = interaction.user.id;
  const emojis = resolveNavEmojis(options);
  const getRow = (disabled = false) =>
    buildNavRow(currentPage, pages.length, emojis, disabled);

  const initialPayload: InteractionReplyOptions = {
    embeds: [pages[currentPage]!],
    components: [getRow()],
    ...(ephemeralFlags !== undefined ? { flags: ephemeralFlags } : {}),
  };

  let message: Message;
  if (interaction.deferred || interaction.replied) {
    message = (await interaction.editReply({
      embeds: [pages[currentPage]!],
      components: [getRow()],
    })) as Message;
  } else {
    message = (await interaction.reply({
      ...initialPayload,
      fetchReply: true,
    })) as Message;
  }

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: timeoutMs,
  });

  collector.on('collect', async (btnInteraction) => {
    if (options.authorIdOnly !== false && btnInteraction.user.id !== authorId) {
      await btnInteraction.reply({
        content: 'You cannot control pagination for this message.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    switch (btnInteraction.customId) {
      case 'page_first':
        currentPage = 0;
        break;
      case 'page_prev':
        currentPage = Math.max(0, currentPage - 1);
        break;
      case 'page_next':
        currentPage = Math.min(pages.length - 1, currentPage + 1);
        break;
      case 'page_last':
        currentPage = pages.length - 1;
        break;
    }

    await btnInteraction.update({
      embeds: [pages[currentPage]!],
      components: [getRow()],
    });
  });

  collector.on('end', async () => {
    try {
      await message.edit({
        components: [getRow(true)],
      });
    } catch {
      // Message may have been deleted
    }
  });

  return message;
}

/**
 * Interactive Components V2 paginator for `SmartContainer` / `ContainerBuilder` pages.
 * Automatically applies `MessageFlags.IsComponentsV2` (combined with `MessageFlags.Ephemeral` if requested).
 */
export async function createPaginatorV2(
  interaction: ChatInputCommandInteraction,
  pages: Array<{ toContainer?: () => any; toJSON?: () => any } | any>,
  options: PaginationOptions = {},
): Promise<Message | undefined> {
  if (pages.length === 0) return undefined;

  const unwrap = (page: any) =>
    page && typeof page.toContainer === 'function' ? page.toContainer() : page;

  const baseFlags = options.ephemeral
    ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
    : MessageFlags.IsComponentsV2;

  if (pages.length === 1) {
    const components = [unwrap(pages[0])];
    if (interaction.deferred || interaction.replied) {
      return (await interaction.editReply({
        components,
        flags: MessageFlags.IsComponentsV2,
      } as any)) as Message;
    }
    return (await interaction.reply({
      components,
      flags: baseFlags,
      fetchReply: true,
    } as any)) as unknown as Message;
  }

  let currentPage = 0;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const authorId = interaction.user.id;
  const emojis = resolveNavEmojis(options);
  const getRow = (disabled = false) =>
    buildNavRow(currentPage, pages.length, emojis, disabled);

  const getPageComponents = (disabled = false) => [
    unwrap(pages[currentPage]),
    getRow(disabled),
  ];

  let message: Message;
  if (interaction.deferred || interaction.replied) {
    message = (await interaction.editReply({
      components: getPageComponents(),
      flags: MessageFlags.IsComponentsV2,
    } as any)) as Message;
  } else {
    message = (await interaction.reply({
      components: getPageComponents(),
      flags: baseFlags,
      fetchReply: true,
    } as any)) as unknown as Message;
  }

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: timeoutMs,
  });

  collector.on('collect', async (btnInteraction) => {
    if (options.authorIdOnly !== false && btnInteraction.user.id !== authorId) {
      await btnInteraction.reply({
        content: 'You cannot control pagination for this message.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    switch (btnInteraction.customId) {
      case 'page_first':
        currentPage = 0;
        break;
      case 'page_prev':
        currentPage = Math.max(0, currentPage - 1);
        break;
      case 'page_next':
        currentPage = Math.min(pages.length - 1, currentPage + 1);
        break;
      case 'page_last':
        currentPage = pages.length - 1;
        break;
    }

    await btnInteraction.update({
      components: getPageComponents(),
      flags: MessageFlags.IsComponentsV2,
    } as any);
  });

  collector.on('end', async () => {
    try {
      await message.edit({
        components: getPageComponents(true),
        flags: MessageFlags.IsComponentsV2,
      } as any);
    } catch {
      // Message may have been deleted
    }
  });

  return message;
}
