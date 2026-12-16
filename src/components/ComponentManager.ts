import type {
  AnySelectMenuInteraction,
  ButtonInteraction,
  ModalSubmitInteraction,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import { ButtonContext, ModalContext, SelectMenuContext } from '../core/Context.js';
import type {
  ButtonDefinition,
  ComponentPattern,
  ModalDefinition,
  SelectMenuDefinition,
} from './types.js';

function matchCustomId(
  pattern: ComponentPattern,
  customId: string,
): { matched: boolean; params: Record<string, string> } {
  if (typeof pattern === 'string') {
    if (pattern === customId) {
      return { matched: true, params: {} };
    }

    // Pattern with placeholders: "role:add:{roleId}" or "user:{id}:ban"
    if (pattern.includes('{') && pattern.includes('}')) {
      const paramNames: string[] = [];
      const regexPattern = pattern.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => {
        paramNames.push(name);
        return '([^:]+)';
      });

      const regex = new RegExp(`^${regexPattern}$`);
      const match = customId.match(regex);
      if (match) {
        const params: Record<string, string> = {};
        paramNames.forEach((name, index) => {
          params[name] = match[index + 1] ?? '';
        });
        return { matched: true, params };
      }
    }

    return { matched: false, params: {} };
  } else if (pattern instanceof RegExp) {
    const match = customId.match(pattern);
    if (match) {
      return {
        matched: true,
        params: match.groups ? { ...match.groups } : {},
      };
    }
  }

  return { matched: false, params: {} };
}

export class ComponentManager {
  private buttons: ButtonDefinition[] = [];
  private selectMenus: SelectMenuDefinition[] = [];
  private modals: ModalDefinition[] = [];

  constructor(private readonly client: BotClient) {}

  registerButton(button: ButtonDefinition): this {
    this.buttons.push(button);
    return this;
  }

  registerSelectMenu(menu: SelectMenuDefinition): this {
    this.selectMenus.push(menu);
    return this;
  }

  registerModal(modal: ModalDefinition): this {
    this.modals.push(modal);
    return this;
  }

  unregister(item: ButtonDefinition | SelectMenuDefinition | ModalDefinition): boolean {
    const btnIdx = this.buttons.indexOf(item as any);
    if (btnIdx !== -1) {
      this.buttons.splice(btnIdx, 1);
      return true;
    }
    const menuIdx = this.selectMenus.indexOf(item as any);
    if (menuIdx !== -1) {
      this.selectMenus.splice(menuIdx, 1);
      return true;
    }
    const modalIdx = this.modals.indexOf(item as any);
    if (modalIdx !== -1) {
      this.modals.splice(modalIdx, 1);
      return true;
    }
    return false;
  }

  unregisterAll(): void {
    this.buttons = [];
    this.selectMenus = [];
    this.modals = [];
  }

  registerMany(items: (ButtonDefinition | SelectMenuDefinition | ModalDefinition)[]): this {
    for (const item of items) {
      if (!('run' in item && 'customId' in item)) continue;
      if (item.type === 'select') {
        this.registerSelectMenu(item as SelectMenuDefinition);
      } else if (item.type === 'modal') {
        this.registerModal(item as ModalDefinition);
      } else {
        this.registerButton(item as ButtonDefinition);
      }
    }
    return this;
  }

  async handleButton(interaction: ButtonInteraction): Promise<void> {
    for (const def of this.buttons) {
      const { matched, params } = matchCustomId(def.customId, interaction.customId);
      if (matched) {
        const ctx = new ButtonContext(this.client, interaction, params);
        try {
          await def.run(ctx);
        } catch (error) {
          this.client.logger.error(`Error in button handler "${interaction.customId}":`, error);
          const handled = await this.client.handleError(error, 'button', {
            name: interaction.customId,
            ctx,
          });
          if (!handled && !interaction.replied && !interaction.deferred) {
            await ctx.replyError('Error', 'An error occurred while handling this button.');
          }
        }
        return;
      }
    }
  }

  async handleSelectMenu(interaction: AnySelectMenuInteraction): Promise<void> {
    for (const def of this.selectMenus) {
      const { matched, params } = matchCustomId(def.customId, interaction.customId);
      if (matched) {
        const ctx = new SelectMenuContext(this.client, interaction, params);
        try {
          await def.run(ctx);
        } catch (error) {
          this.client.logger.error(`Error in select menu "${interaction.customId}":`, error);
          const handled = await this.client.handleError(error, 'selectMenu', {
            name: interaction.customId,
            ctx,
          });
          if (!handled && !interaction.replied && !interaction.deferred) {
            await ctx.replyError('Error', 'An error occurred while handling this selection.');
          }
        }
        return;
      }
    }
  }

  async handleModal(interaction: ModalSubmitInteraction): Promise<void> {
    for (const def of this.modals) {
      const { matched, params } = matchCustomId(def.customId, interaction.customId);
      if (matched) {
        const ctx = new ModalContext(this.client, interaction, params);
        try {
          await def.run(ctx);
        } catch (error) {
          this.client.logger.error(`Error in modal handler "${interaction.customId}":`, error);
          const handled = await this.client.handleError(error, 'modal', {
            name: interaction.customId,
            ctx,
          });
          if (!handled && !interaction.replied && !interaction.deferred) {
            await ctx.replyError('Error', 'An error occurred while handling this modal.');
          }
        }
        return;
      }
    }
  }
}
