import { EmbedBuilder, type APIEmbedField, type User, type GuildMember } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import { formatTextEmoji, getFrameworkEmojis, type EmojiInput } from '../helpers/Emojis.js';

function prefixTitle(emoji: EmojiInput, title: string): string {
  const formatted = formatTextEmoji(emoji).trim();
  return formatted ? `${formatted} ${title}` : title;
}

export const EmbedColors = {
  Success: 0x57f287, // Green
  Error: 0xed4245,   // Red
  Warning: 0xfee75c, // Yellow
  Info: 0x5865f2,    // Blurple
  Default: 0x2b2d31, // Dark
} as const;

export class SmartEmbed extends EmbedBuilder {
  /**
   * Add a field only if the condition evaluates to true.
   */
  addFieldIf(condition: boolean, name: string, value: string, inline = false): this {
    if (condition) {
      this.addFields({ name, value, inline });
    }
    return this;
  }

  /**
   * Add multiple fields only if the condition evaluates to true.
   */
  addFieldsIf(condition: boolean, ...fields: APIEmbedField[]): this {
    if (condition && fields.length > 0) {
      this.addFields(fields);
    }
    return this;
  }

  /**
   * Populate the author info from a Discord User or GuildMember.
   */
  setAuthorUser(userOrMember: User | GuildMember, options?: { url?: string }): this {
    const user = 'user' in userOrMember ? userOrMember.user : userOrMember;
    return this.setAuthor({
      name: user.username,
      iconURL: user.displayAvatarURL(),
      url: options?.url,
    });
  }

  /**
   * Populate the footer info from the BotClient.
   */
  setFooterClient(client: BotClient, text?: string): this {
    const botUser = client.user;
    return this.setFooter({
      text: text ?? botUser?.username ?? 'CordCraft Bot',
      iconURL: botUser?.displayAvatarURL(),
    });
  }

  /**
   * Convenience shortcut to set current timestamp.
   */
  setTimestampNow(): this {
    return this.setTimestamp(new Date());
  }

  // --- Static Preset Builders ---

  static success(title: string, description?: string, emoji?: EmojiInput): SmartEmbed {
    const embed = new SmartEmbed()
      .setColor(EmbedColors.Success)
      .setTitle(prefixTitle(emoji ?? getFrameworkEmojis().success, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static error(title: string, description?: string, emoji?: EmojiInput): SmartEmbed {
    const embed = new SmartEmbed()
      .setColor(EmbedColors.Error)
      .setTitle(prefixTitle(emoji ?? getFrameworkEmojis().error, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static warning(title: string, description?: string, emoji?: EmojiInput): SmartEmbed {
    const embed = new SmartEmbed()
      .setColor(EmbedColors.Warning)
      .setTitle(prefixTitle(emoji ?? getFrameworkEmojis().warning, title));
    if (description) embed.setDescription(description);
    return embed;
  }

  static info(title: string, description?: string, emoji?: EmojiInput): SmartEmbed {
    const embed = new SmartEmbed()
      .setColor(EmbedColors.Info)
      .setTitle(prefixTitle(emoji ?? getFrameworkEmojis().info, title));
    if (description) embed.setDescription(description);
    return embed;
  }
}
