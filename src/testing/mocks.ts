import {
  MessageFlags,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import { BotClient, type BotClientOptions } from '../core/BotClient.js';
import {
  ButtonContext,
  CommandContext,
  ModalContext,
  SelectMenuContext,
} from '../core/Context.js';

export interface MockUserOptions {
  id?: string;
  username?: string;
  tag?: string;
  bot?: boolean;
  avatarURL?: string;
}

export interface MockCommandOptions {
  commandName?: string;
  user?: MockUserOptions;
  guildId?: string | null;
  guildName?: string;
  channelId?: string;
  locale?: string;
  guildLocale?: string;
  roles?: string[];
  permissions?: string[];
  subcommand?: string | null;
  subcommandGroup?: string | null;
  options?: {
    strings?: Record<string, string>;
    integers?: Record<string, number>;
    numbers?: Record<string, number>;
    booleans?: Record<string, boolean>;
    users?: Record<string, any>;
    members?: Record<string, any>;
    channels?: Record<string, any>;
    roles?: Record<string, any>;
    attachments?: Record<string, any>;
  };
  /**
   * Optional simulated button click for `ctx.confirm()` tests:
   * `'confirm'` clicks the first button, `'cancel'` clicks the second, `'timeout'` simulates timeout.
   */
  simulateConfirm?: 'confirm' | 'cancel' | 'timeout';
  /**
   * Optional simulated modal submission fields for `ctx.askModal()` tests.
   * Pass `null` to simulate timeout.
   */
  simulateModalFields?: Record<string, string> | null;
}

export interface RecordedResponses {
  replies: any[];
  edits: any[];
  followUps: any[];
  updates: any[];
  modalsShown: any[];
  /** Bitwise `flags` from every recorded reply, edit, update, or follow-up */
  readonly flags: Array<number | undefined>;
  readonly lastReply: any;
}

export interface MockCommandContextResult {
  ctx: CommandContext;
  client: BotClient;
  interaction: ChatInputCommandInteraction;
  recorded: RecordedResponses;
}

export interface MockButtonContextOptions {
  customId?: string;
  params?: Record<string, string>;
  user?: MockUserOptions;
  guildId?: string | null;
  channelId?: string;
  /** Mark the source message as having `MessageFlags.IsComponentsV2` */
  isV2Message?: boolean;
}

export interface MockSelectMenuContextOptions {
  customId?: string;
  values?: string[];
  params?: Record<string, string>;
  user?: MockUserOptions;
  guildId?: string | null;
  channelId?: string;
  /** Mark the source message as having `MessageFlags.IsComponentsV2` */
  isV2Message?: boolean;
}

export interface MockModalContextOptions {
  customId?: string;
  params?: Record<string, string>;
  fields?: Record<string, string>;
  user?: MockUserOptions;
  guildId?: string | null;
}

/**
 * Create a lightweight in-memory `BotClient` ready for unit tests.
 * Uses SQLite `:memory:` and suppresses noisy info logs by default.
 */
export function createTestClient(options: BotClientOptions = {}): BotClient {
  return new BotClient({
    database: { driver: 'sqlite', filename: ':memory:' },
    logger: { provider: 'console', level: 'error' },
    ...options,
  });
}

function buildMockUser(opts: MockUserOptions = {}) {
  const id = opts.id ?? '100000000000000001';
  const username = opts.username ?? 'TestUser';
  return {
    id,
    username,
    tag: opts.tag ?? `${username}#0001`,
    bot: opts.bot ?? false,
    createdTimestamp: Date.now() - 365 * 24 * 60 * 60 * 1000,
    createdAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
    displayAvatarURL: () => opts.avatarURL ?? 'https://cdn.discordapp.com/embed/avatars/0.png',
  };
}

/**
 * Create a mock `ChatInputCommandInteraction` and wrapped `CommandContext`
 * with captured replies, edits, follow-ups, and optional prompt simulations.
 */
export function createMockCommandContext(
  client?: BotClient,
  opts: MockCommandOptions = {},
): MockCommandContextResult {
  const testClient = client ?? createTestClient();
  const user = buildMockUser(opts.user);
  const guildId = opts.guildId === undefined ? '200000000000000001' : opts.guildId;
  const channelId = opts.channelId ?? '300000000000000001';

  const replies: any[] = [];
  const edits: any[] = [];
  const followUps: any[] = [];
  const updates: any[] = [];
  const modalsShown: any[] = [];

  const recorded: RecordedResponses = {
    replies,
    edits,
    followUps,
    updates,
    modalsShown,
    get flags() {
      return [...replies, ...edits, ...updates, ...followUps].map((p) => p?.flags);
    },
    get lastReply() {
      return edits[edits.length - 1] ?? replies[replies.length - 1];
    },
  };

  const roleCache = new Map<string, any>();
  for (const r of opts.roles ?? []) {
    roleCache.set(r, { id: r, name: `Role-${r}` });
  }

  const member = guildId
    ? {
        id: user.id,
        user,
        roles: { cache: roleCache },
        voice: { channelId: null, channel: null },
        joinedAt: new Date(),
      }
    : null;

  const guild = guildId
    ? {
        id: guildId,
        name: opts.guildName ?? 'Test Guild',
        members: { me: { permissions: { missing: () => [] } } },
      }
    : null;

  const buildResponseMessage = (payload: any) => ({
    id: `msg_${Date.now()}`,
    payload,
    awaitMessageComponent: async ({ filter }: any) => {
      if (!opts.simulateConfirm || opts.simulateConfirm === 'timeout') {
        throw new Error('Collector received no interactions before ending with reason: time');
      }
      const row = payload?.components?.[0]?.toJSON?.() ?? payload?.components?.[0];
      const buttons = row?.components ?? [];
      const targetBtn = opts.simulateConfirm === 'confirm' ? buttons[0] : buttons[1];
      const fakeBtn: any = {
        customId: targetBtn?.custom_id,
        user,
        reply: async (p: any) => replies.push(p),
        update: async (p: any) => {
          updates.push(p);
          return p;
        },
      };
      if (filter && !filter(fakeBtn)) {
        throw new Error('Filtered out');
      }
      return fakeBtn;
    },
  });

  const optData = opts.options ?? {};

  const interaction: any = {
    id: `int_${Date.now()}`,
    commandName: opts.commandName ?? 'test',
    user,
    member,
    guild,
    guildId,
    channel: { id: channelId, nsfw: false },
    channelId,
    locale: opts.locale ?? 'en-US',
    guildLocale: opts.guildLocale ?? 'en-US',
    deferred: false,
    replied: false,
    inGuild: () => Boolean(guildId),
    inCachedGuild: () => Boolean(guildId),
    isChatInputCommand: () => true,
    isContextMenuCommand: () => false,
    isAutocomplete: () => false,
    isButton: () => false,
    isAnySelectMenu: () => false,
    isModalSubmit: () => false,
    memberPermissions: {
      missing: () => [],
    },
    options: {
      getSubcommand: () => opts.subcommand ?? null,
      getSubcommandGroup: () => opts.subcommandGroup ?? null,
      getString: (name: string) => optData.strings?.[name] ?? null,
      getInteger: (name: string) => optData.integers?.[name] ?? null,
      getNumber: (name: string) => optData.numbers?.[name] ?? null,
      getBoolean: (name: string) => optData.booleans?.[name] ?? null,
      getUser: (name: string) => optData.users?.[name] ?? null,
      getMember: (name: string) => optData.members?.[name] ?? null,
      getChannel: (name: string) => optData.channels?.[name] ?? null,
      getRole: (name: string) => optData.roles?.[name] ?? null,
      getAttachment: (name: string) => optData.attachments?.[name] ?? null,
    },
    reply: async (payload: any) => {
      interaction.replied = true;
      replies.push(payload);
      return buildResponseMessage(payload);
    },
    deferReply: async (payload?: any) => {
      interaction.deferred = true;
      replies.push({ deferred: true, ...payload });
      return buildResponseMessage(payload);
    },
    editReply: async (payload: any) => {
      edits.push(payload);
      return buildResponseMessage(payload);
    },
    followUp: async (payload: any) => {
      followUps.push(payload);
      return buildResponseMessage(payload);
    },
    showModal: async (modal: any) => {
      modalsShown.push(modal);
    },
    awaitModalSubmit: async ({ filter }: any) => {
      if (opts.simulateModalFields === null || opts.simulateModalFields === undefined) {
        throw new Error('Collector received no interactions before ending with reason: time');
      }
      const lastModal = modalsShown[modalsShown.length - 1];
      const modalJson = lastModal?.toJSON?.() ?? lastModal;
      const submitted: any = {
        customId: modalJson?.custom_id ?? 'mock_modal',
        user,
        member,
        guild,
        guildId,
        deferred: false,
        replied: false,
        fields: {
          getTextInputValue: (id: string) => opts.simulateModalFields?.[id] ?? '',
        },
        reply: async (p: any) => {
          submitted.replied = true;
          replies.push(p);
          return p;
        },
        deferReply: async (p?: any) => {
          submitted.deferred = true;
          replies.push({ deferred: true, ...p });
          return p;
        },
        editReply: async (p: any) => {
          edits.push(p);
          return p;
        },
      };
      if (filter && !filter(submitted)) {
        throw new Error('Modal submission filtered out');
      }
      return submitted;
    },
  };

  const ctx = new CommandContext(testClient, interaction as ChatInputCommandInteraction);

  return {
    ctx,
    client: testClient,
    interaction: interaction as ChatInputCommandInteraction,
    recorded,
  };
}

/**
 * Create a mock `ButtonContext` for unit-testing button component handlers.
 */
export function createMockButtonContext(
  client?: BotClient,
  opts: MockButtonContextOptions = {},
): {
  ctx: ButtonContext;
  client: BotClient;
  interaction: ButtonInteraction;
  recorded: RecordedResponses;
} {
  const testClient = client ?? createTestClient();
  const user = buildMockUser(opts.user);
  const replies: any[] = [];
  const edits: any[] = [];
  const followUps: any[] = [];
  const updates: any[] = [];
  const modalsShown: any[] = [];

  const recorded: RecordedResponses = {
    replies,
    edits,
    followUps,
    updates,
    modalsShown,
    get flags() {
      return [...replies, ...edits, ...updates, ...followUps].map((p) => p?.flags);
    },
    get lastReply() {
      return updates[updates.length - 1] ?? edits[edits.length - 1] ?? replies[replies.length - 1];
    },
  };

  const interaction: any = {
    customId: opts.customId ?? 'mock_button',
    user,
    member: opts.guildId === null ? null : { id: user.id, user },
    guild: opts.guildId === null ? null : { id: opts.guildId ?? '200000000000000001' },
    guildId: opts.guildId === undefined ? '200000000000000001' : opts.guildId,
    channelId: opts.channelId ?? '300000000000000001',
    message: {
      flags: {
        has: (flag: number) =>
          Boolean(opts.isV2Message && flag === MessageFlags.IsComponentsV2),
      },
    },
    deferred: false,
    replied: false,
    isButton: () => true,
    reply: async (p: any) => {
      interaction.replied = true;
      replies.push(p);
      return p;
    },
    deferUpdate: async () => {
      interaction.deferred = true;
    },
    deferReply: async (p?: any) => {
      interaction.deferred = true;
      replies.push({ deferred: true, ...p });
    },
    editReply: async (p: any) => {
      edits.push(p);
      return p;
    },
    followUp: async (p: any) => {
      followUps.push(p);
      return p;
    },
    update: async (p: any) => {
      interaction.replied = true;
      updates.push(p);
      return p;
    },
  };

  const ctx = new ButtonContext(testClient, interaction as ButtonInteraction, opts.params ?? {});
  return { ctx, client: testClient, interaction: interaction as ButtonInteraction, recorded };
}

/**
 * Create a mock `SelectMenuContext` for unit-testing select menu component handlers.
 */
export function createMockSelectMenuContext(
  client?: BotClient,
  opts: MockSelectMenuContextOptions = {},
): {
  ctx: SelectMenuContext;
  client: BotClient;
  interaction: AnySelectMenuInteraction;
  recorded: RecordedResponses;
} {
  const testClient = client ?? createTestClient();
  const user = buildMockUser(opts.user);
  const replies: any[] = [];
  const edits: any[] = [];
  const followUps: any[] = [];
  const updates: any[] = [];
  const modalsShown: any[] = [];

  const recorded: RecordedResponses = {
    replies,
    edits,
    followUps,
    updates,
    modalsShown,
    get flags() {
      return [...replies, ...edits, ...updates, ...followUps].map((p) => p?.flags);
    },
    get lastReply() {
      return updates[updates.length - 1] ?? edits[edits.length - 1] ?? replies[replies.length - 1];
    },
  };

  const interaction: any = {
    customId: opts.customId ?? 'mock_select',
    values: opts.values ?? [],
    user,
    member: opts.guildId === null ? null : { id: user.id, user },
    guild: opts.guildId === null ? null : { id: opts.guildId ?? '200000000000000001' },
    guildId: opts.guildId === undefined ? '200000000000000001' : opts.guildId,
    channelId: opts.channelId ?? '300000000000000001',
    message: {
      flags: {
        has: (flag: number) =>
          Boolean(opts.isV2Message && flag === MessageFlags.IsComponentsV2),
      },
    },
    deferred: false,
    replied: false,
    isAnySelectMenu: () => true,
    reply: async (p: any) => {
      interaction.replied = true;
      replies.push(p);
      return p;
    },
    deferUpdate: async () => {
      interaction.deferred = true;
    },
    deferReply: async (p?: any) => {
      interaction.deferred = true;
      replies.push({ deferred: true, ...p });
    },
    editReply: async (p: any) => {
      edits.push(p);
      return p;
    },
    followUp: async (p: any) => {
      followUps.push(p);
      return p;
    },
    update: async (p: any) => {
      interaction.replied = true;
      updates.push(p);
      return p;
    },
  };

  const ctx = new SelectMenuContext(
    testClient,
    interaction as AnySelectMenuInteraction,
    opts.params ?? {},
  );
  return {
    ctx,
    client: testClient,
    interaction: interaction as AnySelectMenuInteraction,
    recorded,
  };
}

/**
 * Create a mock `ModalContext` for unit-testing modal submission handlers.
 */
export function createMockModalContext(
  client?: BotClient,
  opts: MockModalContextOptions = {},
): {
  ctx: ModalContext;
  client: BotClient;
  interaction: ModalSubmitInteraction;
  recorded: RecordedResponses;
} {
  const testClient = client ?? createTestClient();
  const user = buildMockUser(opts.user);
  const replies: any[] = [];
  const edits: any[] = [];
  const followUps: any[] = [];
  const updates: any[] = [];
  const modalsShown: any[] = [];

  const recorded: RecordedResponses = {
    replies,
    edits,
    followUps,
    updates,
    modalsShown,
    get flags() {
      return [...replies, ...edits, ...updates, ...followUps].map((p) => p?.flags);
    },
    get lastReply() {
      return edits[edits.length - 1] ?? replies[replies.length - 1];
    },
  };

  const fields = opts.fields ?? {};
  const interaction: any = {
    customId: opts.customId ?? 'mock_modal',
    user,
    member: opts.guildId === null ? null : { id: user.id, user },
    guild: opts.guildId === null ? null : { id: opts.guildId ?? '200000000000000001' },
    guildId: opts.guildId === undefined ? '200000000000000001' : opts.guildId,
    deferred: false,
    replied: false,
    isModalSubmit: () => true,
    fields: {
      getTextInputValue: (id: string) => fields[id] ?? '',
    },
    reply: async (p: any) => {
      interaction.replied = true;
      replies.push(p);
      return p;
    },
    deferReply: async (p?: any) => {
      interaction.deferred = true;
      replies.push({ deferred: true, ...p });
    },
    editReply: async (p: any) => {
      edits.push(p);
      return p;
    },
    followUp: async (p: any) => {
      followUps.push(p);
      return p;
    },
  };

  const ctx = new ModalContext(testClient, interaction as ModalSubmitInteraction, opts.params ?? {});
  return { ctx, client: testClient, interaction: interaction as ModalSubmitInteraction, recorded };
}
