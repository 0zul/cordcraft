import type { ButtonContext, ModalContext, SelectMenuContext } from '../core/Context.js';

export type ComponentPattern = string | RegExp;

export interface ButtonDefinition {
  type?: 'button';
  customId: ComponentPattern;
  run: (ctx: ButtonContext) => Promise<void> | void;
}

export interface SelectMenuDefinition {
  type?: 'select';
  customId: ComponentPattern;
  run: (ctx: SelectMenuContext) => Promise<void> | void;
}

export interface ModalDefinition {
  type?: 'modal';
  customId: ComponentPattern;
  run: (ctx: ModalContext) => Promise<void> | void;
}

/**
 * Define an interactive Button component handler.
 * Supports exact string, parameterized pattern (e.g. `'role:claim:{roleId}'`), or RegExp.
 */
export function defineButton(
  customId: ComponentPattern,
  run: (ctx: ButtonContext) => Promise<void> | void,
): ButtonDefinition {
  return { type: 'button', customId, run };
}

/**
 * Define an interactive Select Menu handler (String, User, Role, Channel, Mentionable).
 */
export function defineSelectMenu(
  customId: ComponentPattern,
  run: (ctx: SelectMenuContext) => Promise<void> | void,
): SelectMenuDefinition {
  return { type: 'select', customId, run };
}

/**
 * Define a Modal Submission handler.
 */
export function defineModal(
  customId: ComponentPattern,
  run: (ctx: ModalContext) => Promise<void> | void,
): ModalDefinition {
  return { type: 'modal', customId, run };
}
