export type TimestampStyle = 't' | 'T' | 'd' | 'D' | 'f' | 'F' | 'R';

/**
 * Fluent Discord markdown formatting helpers.
 */
export const Markdown = {
  bold(text: string | number): string {
    return `**${text}**`;
  },

  italic(text: string | number): string {
    return `*${text}*`;
  },

  strikethrough(text: string | number): string {
    return `~~${text}~~`;
  },

  underline(text: string | number): string {
    return `__${text}__`;
  },

  spoiler(text: string | number): string {
    return `||${text}||`;
  },

  quote(text: string | number): string {
    return `> ${text}`;
  },

  blockQuote(text: string | number): string {
    return `>>> ${text}`;
  },

  code(text: string | number): string {
    return `\`${text}\``;
  },

  codeBlock(text: string | number, lang = ''): string {
    return `\`\`\`${lang}\n${text}\n\`\`\``;
  },

  userMention(id: string): string {
    return `<@${id}>`;
  },

  channelMention(id: string): string {
    return `<#${id}>`;
  },

  roleMention(id: string): string {
    return `<@&${id}>`;
  },

  hyperlink(text: string, url: string, title?: string): string {
    return title ? `[${text}](${url} "${title}")` : `[${text}](${url})`;
  },

  timestamp(dateOrSeconds: Date | number, style: TimestampStyle = 'f'): string {
    const seconds =
      dateOrSeconds instanceof Date
        ? Math.floor(dateOrSeconds.getTime() / 1000)
        : Math.floor(dateOrSeconds);
    return `<t:${seconds}:${style}>`;
  },

  relativeTimestamp(dateOrSeconds: Date | number): string {
    return Markdown.timestamp(dateOrSeconds, 'R');
  },
};
