import { ActivityType, type PresenceData } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type {
  ActivityHelperOptions,
  CustomActivityOptions,
  PresenceActivity,
  PresenceManagerConfig,
  PresencePersistenceAdapter,
  PresenceRotationEntry,
  PresenceRotationOptions,
  PresenceState,
  PresenceStatus,
  PresenceTemplateVariable,
} from './types.js';

export class PresenceManager {
  private lastState: PresenceState | null = null;
  private persistence?: PresencePersistenceAdapter;
  private customVariables: Record<string, PresenceTemplateVariable> = {};
  private rotationTimer: ReturnType<typeof setInterval> | null = null;
  private rotationEntries: PresenceRotationEntry[] = [];
  private rotationOptions: PresenceRotationOptions = {};
  private rotationIndex = 0;
  private readonly restoreOnResume: boolean;

  constructor(
    private readonly client: BotClient,
    config?: PresenceManagerConfig,
  ) {
    this.persistence = config?.persistence;
    this.customVariables = { ...(config?.variables ?? {}) };
    this.restoreOnResume = config?.restoreOnResume ?? true;

    if (config?.initial) {
      this.lastState = config.initial;
    }

    if (config?.rotation && config.rotation.entries.length > 0) {
      this.rotationEntries = [...config.rotation.entries];
      this.rotationOptions = {
        intervalMs: config.rotation.intervalMs,
        shuffle: config.rotation.shuffle,
        immediate: config.rotation.immediate,
        variables: config.rotation.variables,
      };
    }

    this.attachLifecycleHooks();
  }

  private attachLifecycleHooks(): void {
    this.client.once('ready', () => {
      void this.handleReady();
    });

    if (this.restoreOnResume) {
      this.client.on('shardResume', (shardId: number) => {
        void this.handleShardResume(shardId);
      });
    }
  }

  private async handleReady(): Promise<void> {
    try {
      // 1. If persistence has a saved state and no explicit state was set yet, restore it
      if (!this.lastState && this.persistence) {
        const saved = await this.persistence.load();
        if (saved) {
          this.lastState = saved;
          await this.applyState(saved);
          return;
        }
      }

      // 2. If rotation was configured in constructor options, start it now
      if (this.rotationEntries.length > 0 && !this.rotationTimer) {
        this.startRotation(this.rotationEntries, this.rotationOptions);
        return;
      }

      // 3. Otherwise apply queued/initial state if present
      if (this.lastState) {
        await this.applyState(this.lastState);
      }
    } catch (err) {
      this.client.logger.error('[Presence] Failed to initialize presence on ready:', err);
    }
  }

  private async handleShardResume(shardId: number): Promise<void> {
    try {
      let state = this.lastState;
      if (!state && this.persistence) {
        state = (await this.persistence.load()) ?? null;
      }
      if (!state) return;

      await this.applyState({
        ...state,
        shardId: state.shardId ?? shardId,
      });
    } catch (err) {
      this.client.logger.error(
        `[Presence] Failed to restore presence on shard ${shardId} resume:`,
        err,
      );
    }
  }

  /**
   * Configure or replace the persistence adapter at runtime.
   */
  setPersistence(adapter?: PresencePersistenceAdapter): this {
    this.persistence = adapter;
    return this;
  }

  /**
   * Register additional template variables usable as `{varName}` in activity text.
   */
  setVariables(variables: Record<string, PresenceTemplateVariable>): this {
    this.customVariables = { ...this.customVariables, ...variables };
    return this;
  }

  /**
   * Returns the most recently set presence state (or `null` if none has been set).
   */
  getCurrent(): PresenceState | null {
    return this.lastState ? { ...this.lastState } : null;
  }

  /**
   * Whether interval-based status rotation is currently active.
   */
  get isRotating(): boolean {
    return this.rotationTimer !== null;
  }

  /**
   * Set the bot's full presence (status, activities, afk, shardId).
   * If called before the client is ready, queues it to apply automatically on `ready`.
   */
  async set(
    state: PresenceState,
    options: { persist?: boolean; stopRotation?: boolean } = {},
  ): Promise<PresenceState> {
    if (options.stopRotation !== false) {
      this.stopRotation();
    }

    const nextState: PresenceState = {
      status: state.status ?? this.lastState?.status ?? 'online',
      afk: state.afk ?? false,
      activities: state.activities ?? [],
      ...(state.shardId !== undefined ? { shardId: state.shardId } : {}),
    };

    this.lastState = nextState;

    if (options.persist !== false && this.persistence) {
      await this.persistence.save(nextState);
    }

    if (this.client.user) {
      await this.applyState(nextState);
    }

    return nextState;
  }

  /**
   * Update only the bot's online status (`online` | `idle` | `dnd` | `invisible`)
   * while preserving current activities.
   */
  async setStatus(
    status: PresenceStatus,
    options: { persist?: boolean } = {},
  ): Promise<PresenceState> {
    return this.set(
      {
        status,
        activities: this.lastState?.activities ?? [],
        afk: this.lastState?.afk,
        shardId: this.lastState?.shardId,
      },
      { persist: options.persist, stopRotation: false },
    );
  }

  /**
   * Set a "Playing <name>" activity (`ActivityType.Playing`).
   */
  async playing(name: string, options: ActivityHelperOptions = {}): Promise<PresenceState> {
    return this.setActivity({ name, type: ActivityType.Playing }, options);
  }

  /**
   * Set a "Listening to <name>" activity (`ActivityType.Listening`).
   */
  async listening(name: string, options: ActivityHelperOptions = {}): Promise<PresenceState> {
    return this.setActivity({ name, type: ActivityType.Listening }, options);
  }

  /**
   * Set a "Watching <name>" activity (`ActivityType.Watching`).
   */
  async watching(name: string, options: ActivityHelperOptions = {}): Promise<PresenceState> {
    return this.setActivity({ name, type: ActivityType.Watching }, options);
  }

  /**
   * Set a "Competing in <name>" activity (`ActivityType.Competing`).
   */
  async competing(name: string, options: ActivityHelperOptions = {}): Promise<PresenceState> {
    return this.setActivity({ name, type: ActivityType.Competing }, options);
  }

  /**
   * Set a "Streaming <name>" activity (`ActivityType.Streaming`) with a Twitch/YouTube URL.
   */
  async streaming(
    name: string,
    url: string,
    options: ActivityHelperOptions = {},
  ): Promise<PresenceState> {
    return this.setActivity({ name, type: ActivityType.Streaming, url }, options);
  }

  /**
   * Set a Custom Status (`ActivityType.Custom`) with `state` and optional Unicode `emoji` prefix helper.
   *
   * @example
   * ```ts
   * await client.presenceManager.custom('Watching {guilds} servers', { emoji: '✨', status: 'online' });
   * ```
   */
  async custom(state: string, options: CustomActivityOptions = {}): Promise<PresenceState> {
    const formattedState =
      options.emoji && !state.startsWith(options.emoji)
        ? `${options.emoji} ${state}`
        : state;

    return this.setActivity(
      {
        name: options.name ?? 'Custom Status',
        type: ActivityType.Custom,
        state: formattedState,
      },
      options,
    );
  }

  private async setActivity(
    activity: PresenceActivity,
    options: ActivityHelperOptions,
  ): Promise<PresenceState> {
    return this.set(
      {
        status: options.status ?? this.lastState?.status ?? 'online',
        afk: options.afk ?? false,
        shardId: options.shardId,
        activities: [activity],
      },
      {
        persist: options.persist,
        stopRotation: options.stopRotation,
      },
    );
  }

  /**
   * Clear activities, stop rotation, reset status to `'online'`, and clear persisted state if configured.
   */
  async clear(): Promise<void> {
    this.stopRotation();
    this.lastState = null;

    if (this.persistence?.clear) {
      await this.persistence.clear();
    }

    if (this.client.user) {
      this.client.user.setPresence({ status: 'online', activities: [] });
    }
  }

  /**
   * Manually restore presence from persistence (or re-apply the last known presence).
   */
  async restore(): Promise<PresenceState | null> {
    let state = this.lastState;
    if (this.persistence) {
      const loaded = await this.persistence.load();
      if (loaded) {
        state = loaded;
        this.lastState = loaded;
      }
    }

    if (state && this.client.user) {
      await this.applyState(state);
    }
    return state;
  }

  /**
   * Start interval-based status rotation with automatic template interpolation
   * (`{guilds}`, `{users}`, `{channels}`, `{commands}`, `{ping}`, plus custom variables).
   */
  startRotation(
    entries: PresenceRotationEntry[],
    options: PresenceRotationOptions = {},
  ): this {
    this.stopRotation();
    if (entries.length === 0) return this;

    this.rotationEntries = [...entries];
    this.rotationOptions = options;
    this.rotationIndex = 0;

    const intervalMs = Math.max(1_000, options.intervalMs ?? 30_000);

    if (options.immediate !== false && this.client.user) {
      void this.tickRotation();
    }

    this.rotationTimer = setInterval(() => {
      void this.tickRotation();
    }, intervalMs);

    if (typeof this.rotationTimer.unref === 'function') {
      this.rotationTimer.unref();
    }

    return this;
  }

  /**
   * Advance the rotation by one step and apply that entry.
   */
  async tickRotation(): Promise<PresenceState | null> {
    if (this.rotationEntries.length === 0) return null;

    let idx: number;
    if (this.rotationOptions.shuffle && this.rotationEntries.length > 1) {
      idx = Math.floor(Math.random() * this.rotationEntries.length);
    } else {
      idx = this.rotationIndex % this.rotationEntries.length;
      this.rotationIndex = (idx + 1) % this.rotationEntries.length;
    }

    const entry = this.rotationEntries[idx]!;
    const resolved = typeof entry === 'function' ? await entry(this.client) : entry;
    this.lastState = resolved;

    if (this.client.user) {
      await this.applyState(resolved, this.rotationOptions.variables);
    }

    return resolved;
  }

  /**
   * Stop any active presence rotation interval.
   */
  stopRotation(): this {
    if (this.rotationTimer) {
      clearInterval(this.rotationTimer);
      this.rotationTimer = null;
    }
    return this;
  }

  /**
   * Interpolate template placeholders like `{guilds}`, `{users}`, `{channels}`, `{commands}`, `{ping}`
   * plus any custom variables.
   */
  async formatTemplate(
    text: string,
    extraVariables?: Record<string, PresenceTemplateVariable>,
  ): Promise<string> {
    if (!text.includes('{')) return text;

    const guildCount = this.client.guilds?.cache?.size ?? 0;
    let memberSum = 0;
    if (this.client.guilds?.cache) {
      for (const guild of this.client.guilds.cache.values()) {
        memberSum += guild.memberCount ?? 0;
      }
    }
    const userCount = memberSum > 0 ? memberSum : (this.client.users?.cache?.size ?? 0);
    const channelCount = this.client.channels?.cache?.size ?? 0;
    const commandCount =
      (this.client.commands?.getAllDefinitions().length ?? 0) +
      (this.client.commands?.prefixCommandCount ?? 0);
    const ping = Math.max(0, Math.round(this.client.ws?.ping ?? 0));

    const builtins: Record<string, string | number> = {
      guilds: guildCount,
      users: userCount,
      channels: channelCount,
      commands: commandCount,
      ping,
    };

    const mergedVars: Record<string, PresenceTemplateVariable> = {
      ...builtins,
      ...this.customVariables,
      ...(extraVariables ?? {}),
    };

    const matches = Array.from(text.matchAll(/\{([a-zA-Z0-9_]+)\}/g));
    if (matches.length === 0) return text;

    const resolvedValues = new Map<string, string>();
    for (const match of matches) {
      const key = match[1]!;
      if (resolvedValues.has(key) || !(key in mergedVars)) continue;
      const raw = mergedVars[key];
      const val = typeof raw === 'function' ? await raw(this.client) : raw;
      resolvedValues.set(key, String(val));
    }

    return text.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key: string) =>
      resolvedValues.has(key) ? resolvedValues.get(key)! : full,
    );
  }

  private async applyState(
    state: PresenceState,
    extraVariables?: Record<string, PresenceTemplateVariable>,
  ): Promise<void> {
    if (!this.client.user) return;

    const activities = await Promise.all(
      (state.activities ?? []).map(async (act) => {
        const name = await this.formatTemplate(act.name, extraVariables);
        const formattedState =
          act.state !== undefined
            ? await this.formatTemplate(act.state, extraVariables)
            : undefined;

        return {
          name,
          type: act.type ?? ActivityType.Playing,
          ...(formattedState !== undefined ? { state: formattedState } : {}),
          ...(act.url !== undefined ? { url: act.url } : {}),
        };
      }),
    );

    const payload: PresenceData = {
      status: state.status ?? 'online',
      afk: state.afk ?? false,
      activities,
      ...(state.shardId !== undefined ? { shardId: state.shardId } : {}),
    };

    this.client.user.setPresence(payload);
  }
}
