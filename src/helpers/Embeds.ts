import {
  EmbedBuilder as DiscordEmbedBuilder,
  Colors,
  type APIEmbed,
  type EmbedData,
} from 'discord.js';
import { formatTextEmoji, getFrameworkEmojis, type EmojiInput } from './Emojis.js';

function withEmojiPrefix(emoji: EmojiInput, title: string): string {
  const formatted = formatTextEmoji(emoji).trim();
  return formatted ? `${formatted} ${title}` : title;
}

export class CustomEmbed extends DiscordEmbedBuilder {
  constructor(data?: EmbedData | APIEmbed) {
    super(data);
  }

  static success(title: string, description?: string, emoji?: EmojiInput): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Green)
      .setTitle(withEmojiPrefix(emoji ?? getFrameworkEmojis().success, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static error(title: string, description?: string, emoji?: EmojiInput): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Red)
      .setTitle(withEmojiPrefix(emoji ?? getFrameworkEmojis().error, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static warning(title: string, description?: string, emoji?: EmojiInput): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Gold)
      .setTitle(withEmojiPrefix(emoji ?? getFrameworkEmojis().warning, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static info(title: string, description?: string, emoji?: EmojiInput): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Blurple)
      .setTitle(withEmojiPrefix(emoji ?? getFrameworkEmojis().info, title));
    if (description) embed.setDescription(description);
    return embed;
  }
}
