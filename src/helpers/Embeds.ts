import {
  EmbedBuilder as DiscordEmbedBuilder,
  Colors,
  type APIEmbed,
  type EmbedData,
} from 'discord.js';

export class CustomEmbed extends DiscordEmbedBuilder {
  constructor(data?: EmbedData | APIEmbed) {
    super(data);
  }

  static success(title: string, description?: string): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Green)
      .setTitle(`✅ ${title}`);
    if (description) embed.setDescription(description);
    return embed;
  }

  static error(title: string, description?: string): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Red)
      .setTitle(`❌ ${title}`);
    if (description) embed.setDescription(description);
    return embed;
  }

  static warning(title: string, description?: string): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Gold)
      .setTitle(`⚠️ ${title}`);
    if (description) embed.setDescription(description);
    return embed;
  }

  static info(title: string, description?: string): DiscordEmbedBuilder {
    const embed = new DiscordEmbedBuilder()
      .setColor(Colors.Blurple)
      .setTitle(`ℹ️ ${title}`);
    if (description) embed.setDescription(description);
    return embed;
  }
}
