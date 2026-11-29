import {
  ApplicationCommandOptionType,
  ChannelType,
  type ApplicationCommandOptionData,
  type PermissionResolvable,
} from 'discord.js';
import {
  defineCommand,
  type SlashCommandDefinition,
  type SubcommandDefinition,
  type SubcommandGroupDefinition,
} from './types.js';
import type { AutocompleteContext, CommandContext } from '../core/Context.js';
import type { Guard } from '../guards/types.js';

export class SubcommandBuilder {
  private options: ApplicationCommandOptionData[] = [];
  private guards: Guard<CommandContext>[] = [];
  private handler?: (ctx: CommandContext) => Promise<void> | void;
  private autocompleteHandler?: (ctx: AutocompleteContext) => Promise<void> | void;

  constructor(
    public readonly name: string,
    public readonly description: string,
  ) {}

  addGuards(...guards: Guard<CommandContext>[]): this {
    this.guards.push(...guards);
    return this;
  }

  addGuard(guard: Guard<CommandContext>): this {
    this.guards.push(guard);
    return this;
  }

  addStringOption(
    name: string,
    description: string,
    required = false,
    options?: {
      choices?: { name: string; value: string }[];
      autocomplete?: boolean;
      minLength?: number;
      maxLength?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.String,
      name,
      description,
      required,
      choices: options?.choices,
      autocomplete: options?.autocomplete,
      minLength: options?.minLength,
      maxLength: options?.maxLength,
    });
    return this;
  }

  addIntegerOption(
    name: string,
    description: string,
    required = false,
    options?: {
      choices?: { name: string; value: number }[];
      autocomplete?: boolean;
      minValue?: number;
      maxValue?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Integer,
      name,
      description,
      required,
      choices: options?.choices,
      autocomplete: options?.autocomplete,
      minValue: options?.minValue,
      maxValue: options?.maxValue,
    });
    return this;
  }

  addNumberOption(
    name: string,
    description: string,
    required = false,
    options?: {
      minValue?: number;
      maxValue?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Number,
      name,
      description,
      required,
      minValue: options?.minValue,
      maxValue: options?.maxValue,
    });
    return this;
  }

  addBooleanOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Boolean,
      name,
      description,
      required,
    });
    return this;
  }

  addUserOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.User,
      name,
      description,
      required,
    });
    return this;
  }

  addRoleOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Role,
      name,
      description,
      required,
    });
    return this;
  }

  addChannelOption(
    name: string,
    description: string,
    required = false,
    channelTypes?: ChannelType[],
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Channel,
      name,
      description,
      required,
      channelTypes: channelTypes as any,
    });
    return this;
  }

  addAttachmentOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Attachment,
      name,
      description,
      required,
    });
    return this;
  }

  setHandler(handler: (ctx: CommandContext) => Promise<void> | void): this {
    this.handler = handler;
    return this;
  }

  setAutocomplete(handler: (ctx: AutocompleteContext) => Promise<void> | void): this {
    this.autocompleteHandler = handler;
    return this;
  }

  build(): SubcommandDefinition {
    if (!this.handler) {
      throw new Error(`Subcommand "${this.name}" must have an execution handler (.setHandler).`);
    }

    return {
      description: this.description,
      options: this.options as any,
      guards: this.guards.length > 0 ? this.guards : undefined,
      run: this.handler,
      autocomplete: this.autocompleteHandler,
    };
  }
}

export class SubcommandGroupBuilder {
  private subcommands: Record<string, SubcommandDefinition> = {};

  constructor(
    public readonly name: string,
    public readonly description: string,
  ) {}

  addSubcommand(
    name: string,
    description: string,
    fn: (sub: SubcommandBuilder) => SubcommandBuilder,
  ): this {
    const builder = new SubcommandBuilder(name, description);
    this.subcommands[name] = fn(builder).build();
    return this;
  }

  build(): SubcommandGroupDefinition {
    return {
      description: this.description,
      subcommands: this.subcommands,
    };
  }
}

export class CommandBuilder {
  private category?: string;
  private cooldown?: number;
  private guildOnly = false;
  private ownerOnly = false;
  private userPermissions?: PermissionResolvable[];
  private botPermissions?: PermissionResolvable[];
  private guards: Guard<CommandContext>[] = [];
  private options: ApplicationCommandOptionData[] = [];
  private subcommands: Record<string, SubcommandDefinition> = {};
  private groups: Record<string, SubcommandGroupDefinition> = {};
  private handler?: (ctx: CommandContext) => Promise<void> | void;
  private autocompleteHandler?: (ctx: AutocompleteContext) => Promise<void> | void;

  constructor(
    public readonly name: string,
    public readonly description: string,
  ) {}

  addGuards(...guards: Guard<CommandContext>[]): this {
    this.guards.push(...guards);
    return this;
  }

  addGuard(guard: Guard<CommandContext>): this {
    this.guards.push(guard);
    return this;
  }

  setCategory(category: string): this {
    this.category = category;
    return this;
  }

  setCooldown(seconds: number): this {
    this.cooldown = seconds;
    return this;
  }

  setGuildOnly(guildOnly = true): this {
    this.guildOnly = guildOnly;
    return this;
  }

  setOwnerOnly(ownerOnly = true): this {
    this.ownerOnly = ownerOnly;
    return this;
  }

  setUserPermissions(...permissions: PermissionResolvable[]): this {
    this.userPermissions = permissions;
    return this;
  }

  setBotPermissions(...permissions: PermissionResolvable[]): this {
    this.botPermissions = permissions;
    return this;
  }

  addStringOption(
    name: string,
    description: string,
    required = false,
    options?: {
      choices?: { name: string; value: string }[];
      autocomplete?: boolean;
      minLength?: number;
      maxLength?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.String,
      name,
      description,
      required,
      choices: options?.choices,
      autocomplete: options?.autocomplete,
      minLength: options?.minLength,
      maxLength: options?.maxLength,
    });
    return this;
  }

  addIntegerOption(
    name: string,
    description: string,
    required = false,
    options?: {
      choices?: { name: string; value: number }[];
      autocomplete?: boolean;
      minValue?: number;
      maxValue?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Integer,
      name,
      description,
      required,
      choices: options?.choices,
      autocomplete: options?.autocomplete,
      minValue: options?.minValue,
      maxValue: options?.maxValue,
    });
    return this;
  }

  addNumberOption(
    name: string,
    description: string,
    required = false,
    options?: {
      minValue?: number;
      maxValue?: number;
    },
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Number,
      name,
      description,
      required,
      minValue: options?.minValue,
      maxValue: options?.maxValue,
    });
    return this;
  }

  addBooleanOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Boolean,
      name,
      description,
      required,
    });
    return this;
  }

  addUserOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.User,
      name,
      description,
      required,
    });
    return this;
  }

  addRoleOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Role,
      name,
      description,
      required,
    });
    return this;
  }

  addChannelOption(
    name: string,
    description: string,
    required = false,
    channelTypes?: ChannelType[],
  ): this {
    this.options.push({
      type: ApplicationCommandOptionType.Channel,
      name,
      description,
      required,
      channelTypes: channelTypes as any,
    });
    return this;
  }

  addAttachmentOption(name: string, description: string, required = false): this {
    this.options.push({
      type: ApplicationCommandOptionType.Attachment,
      name,
      description,
      required,
    });
    return this;
  }

  addSubcommand(
    name: string,
    description: string,
    fn: (sub: SubcommandBuilder) => SubcommandBuilder,
  ): this {
    const builder = new SubcommandBuilder(name, description);
    this.subcommands[name] = fn(builder).build();
    return this;
  }

  addSubcommandGroup(
    name: string,
    description: string,
    fn: (group: SubcommandGroupBuilder) => SubcommandGroupBuilder,
  ): this {
    const builder = new SubcommandGroupBuilder(name, description);
    this.groups[name] = fn(builder).build();
    return this;
  }

  setHandler(handler: (ctx: CommandContext) => Promise<void> | void): this {
    this.handler = handler;
    return this;
  }

  setAutocomplete(handler: (ctx: AutocompleteContext) => Promise<void> | void): this {
    this.autocompleteHandler = handler;
    return this;
  }

  build(): SlashCommandDefinition {
    const hasSubcommands = Object.keys(this.subcommands).length > 0;
    const hasGroups = Object.keys(this.groups).length > 0;

    if (!this.handler && !hasSubcommands && !hasGroups) {
      throw new Error(
        `Command "${this.name}" must have either an execution handler (.setHandler) or subcommands/groups.`,
      );
    }

    return defineCommand({
      name: this.name,
      description: this.description,
      category: this.category,
      cooldown: this.cooldown,
      guildOnly: this.guildOnly,
      ownerOnly: this.ownerOnly,
      userPermissions: this.userPermissions,
      botPermissions: this.botPermissions,
      guards: this.guards.length > 0 ? this.guards : undefined,
      options: this.options,
      subcommands: hasSubcommands ? this.subcommands : undefined,
      groups: hasGroups ? this.groups : undefined,
      run: this.handler,
      autocomplete: this.autocompleteHandler,
    });
  }
}
