import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ContextMenuCommandInteraction,
  type EmbedBuilder,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import { CustomEmbed } from './Embeds.js';
import {
  getFrameworkEmojis,
  resolveButtonEmoji,
  type EmojiInput,
} from './Emojis.js';

export type PromptableInteraction =
  | ChatInputCommandInteraction
  | ContextMenuCommandInteraction;

export interface ConfirmOptions {
  /** Embed title (defaults to 'Confirmation Required' if description is provided) */
  title?: string;
  /** Embed description text */
  description?: string;
  /** Optional plain message content instead of (or in addition to) an embed */
  content?: string;
  /** Custom embed to display instead of the default warning embed */
  embed?: EmbedBuilder;
  /** Confirm button label (defaults to 'Confirm') */
  confirmLabel?: string;
  /** Cancel button label (defaults to 'Cancel') */
  cancelLabel?: string;
  /** Optional emoji on the Confirm button (supports Unicode or custom `<:name:id>`) */
  confirmEmoji?: EmojiInput;
  /** Optional emoji on the Cancel button (supports Unicode or custom `<:name:id>`) */
  cancelEmoji?: EmojiInput;
  /** Confirm button style (defaults to ButtonStyle.Success) */
  confirmStyle?: ButtonStyle;
  /** Cancel button style (defaults to ButtonStyle.Secondary) */
  cancelStyle?: ButtonStyle;
  /** Whether the prompt should be ephemeral (defaults to true) */
  ephemeral?: boolean;
  /** Timeout in milliseconds before auto-cancelling (defaults to 30_000) */
  timeoutMs?: number;
  /** Restrict button clicks to the original command author (defaults to true) */
  authorIdOnly?: boolean;
  /** Optional status message shown when confirmed */
  confirmMessage?: string;
  /** Optional status message shown when cancelled */
  cancelMessage?: string;
  /** Optional status message shown when timed out */
  timeoutMessage?: string;
}

export interface ModalFieldInput {
  customId: string;
  label: string;
  style?: TextInputStyle;
  placeholder?: string;
  value?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
}

export interface AskModalOptions {
  customId?: string;
  title: string;
  fields: ModalFieldInput[];
  /** Timeout in milliseconds before returning null (defaults to 120_000) */
  timeoutMs?: number;
}

let promptSeq = 0;
function nextPromptId(prefix: string): string {
  promptSeq = (promptSeq + 1) % 1_000_000;
  return `__cc_${prefix}_${Date.now()}_${promptSeq}__`;
}

/**
 * Renders a Confirm / Cancel button prompt and resolves to `true` (confirmed)
 * or `false` (cancelled or timed out).
 */
export async function createConfirmPrompt(
  interaction: PromptableInteraction,
  messageOrOptions: string | ConfirmOptions,
): Promise<boolean> {
  const opts: ConfirmOptions =
    typeof messageOrOptions === 'string'
      ? { description: messageOrOptions }
      : messageOrOptions;

  const confirmId = nextPromptId('confirm_yes');
  const cancelId = nextPromptId('confirm_no');
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const authorIdOnly = opts.authorIdOnly ?? true;
  const ephemeral = opts.ephemeral ?? true;

  const defaultEmojis = getFrameworkEmojis();
  const confirmEmoji = opts.confirmEmoji ?? defaultEmojis.confirm;
  const cancelEmoji = opts.cancelEmoji ?? defaultEmojis.cancel;

  const buildRow = (disabled: boolean) => {
    const confirmBtn = new ButtonBuilder()
      .setCustomId(confirmId)
      .setLabel(opts.confirmLabel ?? 'Confirm')
      .setStyle(opts.confirmStyle ?? ButtonStyle.Success)
      .setDisabled(disabled);
    if (confirmEmoji) confirmBtn.setEmoji(resolveButtonEmoji(confirmEmoji));

    const cancelBtn = new ButtonBuilder()
      .setCustomId(cancelId)
      .setLabel(opts.cancelLabel ?? 'Cancel')
      .setStyle(opts.cancelStyle ?? ButtonStyle.Secondary)
      .setDisabled(disabled);
    if (cancelEmoji) cancelBtn.setEmoji(resolveButtonEmoji(cancelEmoji));

    return new ActionRowBuilder<ButtonBuilder>().addComponents(confirmBtn, cancelBtn);
  };

  const embeds: EmbedBuilder[] = [];
  if (opts.embed) {
    embeds.push(opts.embed);
  } else if (opts.title || opts.description) {
    embeds.push(
      CustomEmbed.warning(
        opts.title ?? 'Confirmation Required',
        opts.description,
      ),
    );
  }

  const payload = {
    content: opts.content,
    embeds: embeds.length > 0 ? embeds : undefined,
    components: [buildRow(false)],
  };

  let responseMessage: any;
  if (interaction.deferred || interaction.replied) {
    responseMessage = await interaction.editReply(payload);
  } else {
    responseMessage = await interaction.reply({
      ...payload,
      ephemeral,
      fetchReply: true,
    });
  }

  try {
    const collected: ButtonInteraction = await responseMessage.awaitMessageComponent({
      componentType: ComponentType.Button,
      time: timeoutMs,
      filter: (btn: ButtonInteraction) => {
        if (btn.customId !== confirmId && btn.customId !== cancelId) return false;
        if (authorIdOnly && btn.user.id !== interaction.user.id) {
          void btn.reply({
            content: 'Only the command author can respond to this prompt.',
            ephemeral: true,
          }).catch(() => {});
          return false;
        }
        return true;
      },
    });

    const confirmed = collected.customId === confirmId;
    const statusText = confirmed ? opts.confirmMessage : opts.cancelMessage;

    await collected.update({
      ...(statusText !== undefined ? { content: statusText, embeds: [] } : {}),
      components: [buildRow(true)],
    }).catch(() => {});

    return confirmed;
  } catch {
    // Timed out — disable buttons cleanly
    await interaction.editReply({
      ...(opts.timeoutMessage !== undefined
        ? { content: opts.timeoutMessage, embeds: [] }
        : {}),
      components: [buildRow(true)],
    }).catch(() => {});

    return false;
  }
}

/**
 * Displays a Discord Modal and awaits the user's submission.
 * Returns the submitted `ModalSubmitInteraction`, or `null` on timeout.
 */
export async function showAndAwaitModal(
  interaction: PromptableInteraction,
  modalOrOptions: ModalBuilder | AskModalOptions,
  timeoutMs?: number,
): Promise<ModalSubmitInteraction | null> {
  let modal: ModalBuilder;
  let customId: string;
  let effectiveTimeout: number;

  if (modalOrOptions instanceof ModalBuilder) {
    modal = modalOrOptions;
    const data = modal.toJSON();
    customId = data.custom_id ?? nextPromptId('modal');
    if (!data.custom_id) {
      modal.setCustomId(customId);
    }
    effectiveTimeout = timeoutMs ?? 120_000;
  } else {
    customId = modalOrOptions.customId ?? nextPromptId('modal');
    effectiveTimeout = timeoutMs ?? modalOrOptions.timeoutMs ?? 120_000;
    modal = new ModalBuilder().setCustomId(customId).setTitle(modalOrOptions.title);

    for (const field of modalOrOptions.fields.slice(0, 5)) {
      const input = new TextInputBuilder()
        .setCustomId(field.customId)
        .setLabel(field.label)
        .setStyle(field.style ?? TextInputStyle.Short);

      if (field.placeholder !== undefined) input.setPlaceholder(field.placeholder);
      if (field.value !== undefined) input.setValue(field.value);
      if (field.required !== undefined) input.setRequired(field.required);
      if (field.minLength !== undefined) input.setMinLength(field.minLength);
      if (field.maxLength !== undefined) input.setMaxLength(field.maxLength);

      modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
    }
  }

  await interaction.showModal(modal);

  try {
    return await interaction.awaitModalSubmit({
      time: effectiveTimeout,
      filter: (submitted) =>
        submitted.customId === customId && submitted.user.id === interaction.user.id,
    });
  } catch {
    return null;
  }
}

export type ModalContextFactory<T> = (client: BotClient, interaction: ModalSubmitInteraction) => T;
