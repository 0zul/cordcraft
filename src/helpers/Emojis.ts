import type { APIMessageComponentEmoji, ComponentEmojiResolvable } from 'discord.js';

/**
 * Accepts a Unicode emoji (`'✅'`), a Discord custom emoji string (`'<:ok:123456789>'`
 * or `'<a:spin:123456789>'`), or a Discord emoji object (`{ id, name, animated }`).
 */
export type EmojiInput = string | APIMessageComponentEmoji;

export interface FrameworkEmojis {
  /** Prefix emoji for success embeds (default `'✅'`) */
  success: EmojiInput;
  /** Prefix emoji for error embeds (default `'❌'`) */
  error: EmojiInput;
  /** Prefix emoji for warning embeds (default `'⚠️'`) */
  warning: EmojiInput;
  /** Prefix emoji for info embeds (default `'ℹ️'`) */
  info: EmojiInput;
  /** Paginator first-page button emoji (default `'⏮️'`) */
  firstPage: EmojiInput;
  /** Paginator previous-page button emoji (default `'◀️'`) */
  prevPage: EmojiInput;
  /** Paginator next-page button emoji (default `'▶️'`) */
  nextPage: EmojiInput;
  /** Paginator last-page button emoji (default `'⏭️'`) */
  lastPage: EmojiInput;
  /** Optional emoji shown on `ctx.confirm()` Confirm button */
  confirm?: EmojiInput;
  /** Optional emoji shown on `ctx.confirm()` Cancel button */
  cancel?: EmojiInput;
}

export const DEFAULT_FRAMEWORK_EMOJIS: FrameworkEmojis = {
  success: '✅',
  error: '❌',
  warning: '⚠️',
  info: 'ℹ️',
  firstPage: '⏮️',
  prevPage: '◀️',
  nextPage: '▶️',
  lastPage: '⏭️',
};

let activeEmojis: FrameworkEmojis = { ...DEFAULT_FRAMEWORK_EMOJIS };

const CUSTOM_EMOJI_REGEX = /^<(a?):([a-zA-Z0-9_]+):(\d+)>$/;

/**
 * Format an `EmojiInput` as a string suitable for embed titles, descriptions, or messages.
 */
export function formatTextEmoji(emoji: EmojiInput): string {
  if (typeof emoji === 'string') return emoji;
  if (emoji.id) {
    const prefix = emoji.animated ? 'a' : '';
    return `<${prefix}:${emoji.name ?? 'emoji'}:${emoji.id}>`;
  }
  return emoji.name ?? '';
}

/**
 * Resolve an `EmojiInput` into a `ComponentEmojiResolvable` suitable for `ButtonBuilder.setEmoji()`.
 * Cleanly parses `<:name:id>` and `<a:name:id>` custom emoji strings as well as Unicode emojis.
 */
export function resolveButtonEmoji(emoji: EmojiInput): ComponentEmojiResolvable {
  if (typeof emoji !== 'string') return emoji;
  const trimmed = emoji.trim();
  const match = trimmed.match(CUSTOM_EMOJI_REGEX);
  if (match) {
    return {
      animated: match[1] === 'a',
      name: match[2],
      id: match[3],
    };
  }
  return trimmed;
}

/**
 * Configure global default emojis used across CordCraft embeds, paginators, and prompt buttons.
 */
export function configureEmojis(overrides: Partial<FrameworkEmojis>): FrameworkEmojis {
  activeEmojis = { ...activeEmojis, ...overrides };
  return { ...activeEmojis };
}

/**
 * Get the current active framework emoji configuration.
 */
export function getFrameworkEmojis(): FrameworkEmojis {
  return { ...activeEmojis };
}

/**
 * Reset framework emojis back to built-in Unicode defaults.
 */
export function resetFrameworkEmojis(): FrameworkEmojis {
  activeEmojis = { ...DEFAULT_FRAMEWORK_EMOJIS };
  return { ...activeEmojis };
}
