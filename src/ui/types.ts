import type {
  ButtonStyle,
  ComponentEmojiResolvable,
  SelectMenuComponentOptionData,
} from 'discord.js';
import type { ButtonContext, SelectMenuContext } from '../core/Context.js';

export interface InlineButtonOptions {
  label?: string;
  customId?: string;
  style?: ButtonStyle;
  emoji?: ComponentEmojiResolvable;
  disabled?: boolean;
  url?: string;
  /** Discord monetization SKU ID for `ButtonStyle.Premium` buttons */
  skuId?: string;
  onClick?: (ctx: ButtonContext) => Promise<void> | void;
  ttlMs?: number;
  maxUses?: number;
  authorIdOnly?: string;
}

export interface InlineSelectMenuOptions {
  customId?: string;
  placeholder?: string;
  minValues?: number;
  maxValues?: number;
  disabled?: boolean;
  options: SelectMenuComponentOptionData[];
  onSelect?: (ctx: SelectMenuContext) => Promise<void> | void;
  ttlMs?: number;
  maxUses?: number;
  authorIdOnly?: string;
}
