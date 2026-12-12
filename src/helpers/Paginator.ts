import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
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

export async function createPaginator(
  interaction: ChatInputCommandInteraction,
  pages: EmbedBuilder[],
  options: PaginationOptions = {},
): Promise<Message | undefined> {
  if (pages.length === 0) return undefined;

  if (pages.length === 1) {
    if (interaction.deferred || interaction.replied) {
      return (await interaction.editReply({
        embeds: [pages[0]!],
      })) as Message;
    }
    return (await interaction.reply({
      embeds: [pages[0]!],
      ephemeral: options.ephemeral ?? false,
      fetchReply: true,
    })) as Message;
  }

  let currentPage = 0;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const authorId = interaction.user.id;

  const defaults = getFrameworkEmojis();
  const firstEmoji = resolveButtonEmoji(options.emojis?.firstPage ?? defaults.firstPage);
  const prevEmoji = resolveButtonEmoji(options.emojis?.prevPage ?? defaults.prevPage);
  const nextEmoji = resolveButtonEmoji(options.emojis?.nextPage ?? defaults.nextPage);
  const lastEmoji = resolveButtonEmoji(options.emojis?.lastPage ?? defaults.lastPage);

  const getRow = (disabled = false): ActionRowBuilder<ButtonBuilder> => {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('page_first')
        .setEmoji(firstEmoji)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || currentPage === 0),
      new ButtonBuilder()
        .setCustomId('page_prev')
        .setEmoji(prevEmoji)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled || currentPage === 0),
      new ButtonBuilder()
        .setCustomId('page_indicator')
        .setLabel(`${currentPage + 1} / ${pages.length}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId('page_next')
        .setEmoji(nextEmoji)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled || currentPage === pages.length - 1),
      new ButtonBuilder()
        .setCustomId('page_last')
        .setEmoji(lastEmoji)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || currentPage === pages.length - 1),
    );
  };

  const initialPayload: InteractionReplyOptions = {
    embeds: [pages[currentPage]!],
    components: [getRow()],
    ephemeral: options.ephemeral ?? false,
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
        ephemeral: true,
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
