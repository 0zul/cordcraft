import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ColorPickerBuilder,
  ComponentType,
  ContainerBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ContextMenuCommandInteraction,
  type EmbedBuilder,
  type MessageActionRowComponentBuilder,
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
  /** Embed/container title (defaults to 'Confirmation Required' if description is provided) */
  title?: string;
  /** Embed/container description text */
  description?: string;
  /** Optional plain message content instead of (or in addition to) an embed (legacy `confirm` only) */
  content?: string;
  /** Custom embed to display instead of the default warning embed (legacy `confirm` only) */
  embed?: EmbedBuilder;
  /** Accent bar color for `confirmV2` container (defaults to `0xf39c12`) */
  accentColor?: number;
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

export interface ModalLabelInput {
  /** Label shown above the modal input */
  label: string;
  /** Optional helper description shown beneath the label */
  description?: string;
  /** Text input field inside this label */
  textInput?: Omit<ModalFieldInput, 'label'> & { label?: string };
  /** Native ColorPickerBuilder (or config) inside this label (discord.js 14.29+) */
  colorPicker?:
    | ColorPickerBuilder
    | { customId: string; defaultColor?: number; required?: boolean };
  /** StringSelectMenuBuilder inside this label */
  select?: StringSelectMenuBuilder;
}

export interface AskModalOptions {
  customId?: string;
  title: string;
  /** Classic ActionRow text fields (up to 5) */
  fields?: ModalFieldInput[];
  /** Modern Components V2 LabelBuilder components (supports descriptions, TextInput, ColorPicker, Select) */
  labels?: (LabelBuilder | ModalLabelInput)[];
  /** Optional Markdown TextDisplay blocks inside the modal */
  textDisplays?: string[];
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
      ...(ephemeral ? { flags: MessageFlags.Ephemeral } : {}),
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
            flags: MessageFlags.Ephemeral,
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
 * Renders a Components V2 Confirm / Cancel card (`ContainerBuilder` + `MessageFlags.IsComponentsV2`)
 * and resolves to `true` (confirmed) or `false` (cancelled or timed out).
 */
export async function createConfirmPromptV2(
  interaction: PromptableInteraction,
  messageOrOptions: string | ConfirmOptions,
): Promise<boolean> {
  const opts: ConfirmOptions =
    typeof messageOrOptions === 'string'
      ? { description: messageOrOptions }
      : messageOrOptions;

  const confirmId = nextPromptId('confirm_v2_yes');
  const cancelId = nextPromptId('confirm_v2_no');
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const authorIdOnly = opts.authorIdOnly ?? true;
  const ephemeral = opts.ephemeral ?? true;
  const accentColor = opts.accentColor ?? 0xf39c12;

  const defaultEmojis = getFrameworkEmojis();
  const confirmEmoji = opts.confirmEmoji ?? defaultEmojis.confirm;
  const cancelEmoji = opts.cancelEmoji ?? defaultEmojis.cancel;

  const buildContainer = (disabled: boolean, overrideText?: string, overrideColor?: number) => {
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

    const row = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      confirmBtn,
      cancelBtn,
    );

    const title = opts.title ?? 'Confirmation Required';
    const bodyText =
      overrideText ??
      (opts.description ? `### ${title}\n${opts.description}` : `### ${title}`);

    return new ContainerBuilder()
      .setAccentColor(overrideColor ?? accentColor)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(bodyText))
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(row);
  };

  const replyFlags = ephemeral
    ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
    : MessageFlags.IsComponentsV2;

  let responseMessage: any;
  if (interaction.deferred || interaction.replied) {
    responseMessage = await interaction.editReply({
      components: [buildContainer(false)],
      flags: MessageFlags.IsComponentsV2,
    } as any);
  } else {
    responseMessage = await interaction.reply({
      components: [buildContainer(false)],
      flags: replyFlags,
      fetchReply: true,
    } as any);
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
            flags: MessageFlags.Ephemeral,
          }).catch(() => {});
          return false;
        }
        return true;
      },
    });

    const confirmed = collected.customId === confirmId;
    const statusText = confirmed ? opts.confirmMessage : opts.cancelMessage;
    const resultColor = confirmed ? 0x2ecc71 : 0x95a5a6;

    await collected
      .update({
        components: [buildContainer(true, statusText, resultColor)],
        flags: MessageFlags.IsComponentsV2,
      } as any)
      .catch(() => {});

    return confirmed;
  } catch {
    await interaction
      .editReply({
        components: [buildContainer(true, opts.timeoutMessage, 0x95a5a6)],
        flags: MessageFlags.IsComponentsV2,
      } as any)
      .catch(() => {});

    return false;
  }
}

/**
 * Displays a Discord Modal (classic ActionRow fields and/or Components V2 `LabelBuilder`s
 * with `TextInput`, `ColorPicker`, `StringSelectMenu`, and `TextDisplay`) and awaits the
 * user's submission. Returns the submitted `ModalSubmitInteraction`, or `null` on timeout.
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

    if (modalOrOptions.textDisplays && modalOrOptions.textDisplays.length > 0) {
      modal.addTextDisplayComponents(
        ...modalOrOptions.textDisplays.map((t) => new TextDisplayBuilder().setContent(t)),
      );
    }

    if (modalOrOptions.labels && modalOrOptions.labels.length > 0) {
      const builtLabels = modalOrOptions.labels.slice(0, 5).map((entry) => {
        if (entry instanceof LabelBuilder) return entry;

        const lbl = new LabelBuilder().setLabel(entry.label);
        if (entry.description) lbl.setDescription(entry.description);

        if (entry.textInput) {
          const input = new TextInputBuilder()
            .setCustomId(entry.textInput.customId)
            .setStyle(entry.textInput.style ?? TextInputStyle.Short);
          if (entry.textInput.placeholder !== undefined) {
            input.setPlaceholder(entry.textInput.placeholder);
          }
          if (entry.textInput.value !== undefined) input.setValue(entry.textInput.value);
          if (entry.textInput.required !== undefined) input.setRequired(entry.textInput.required);
          if (entry.textInput.minLength !== undefined) input.setMinLength(entry.textInput.minLength);
          if (entry.textInput.maxLength !== undefined) input.setMaxLength(entry.textInput.maxLength);
          lbl.setTextInputComponent(input);
        } else if (entry.colorPicker) {
          const picker =
            entry.colorPicker instanceof ColorPickerBuilder
              ? entry.colorPicker
              : (() => {
                  const p = new ColorPickerBuilder().setCustomId(entry.colorPicker.customId);
                  if (entry.colorPicker.defaultColor !== undefined) {
                    p.setDefaultColor(entry.colorPicker.defaultColor);
                  }
                  if (entry.colorPicker.required !== undefined) {
                    p.setRequired(entry.colorPicker.required);
                  }
                  return p;
                })();
          lbl.setColorPickerComponent(picker);
        } else if (entry.select) {
          lbl.setStringSelectMenuComponent(entry.select);
        }

        return lbl;
      });
      modal.addLabelComponents(...builtLabels);
    }

    for (const field of (modalOrOptions.fields ?? []).slice(0, 5)) {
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
