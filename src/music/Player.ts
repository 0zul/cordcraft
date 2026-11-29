import { EventEmitter } from 'node:events';
import { Queue } from './Queue.js';
import type { MusicNode } from './MusicNode.js';
import type {
  FilterOptions,
  LoopMode,
  PlayerCreateOptions,
  SearchPlatform,
  SearchResult,
  Track,
} from './types.js';
import type { MusicManager } from './MusicManager.js';

export class Player extends EventEmitter {
  public readonly guildId: string;
  public voiceChannelId: string;
  public textChannelId?: string;
  public node: MusicNode;
  public readonly queue = new Queue();

  public playing = false;
  public paused = false;
  public position = 0;
  public ping = -1;
  public connected = false;
  public volume: number;
  public loop: LoopMode = 'none';
  public selfDeaf: boolean;
  public selfMute: boolean;
  public filters: FilterOptions = {};

  private autoLeaveTimer: any = null;

  constructor(
    public readonly manager: MusicManager,
    node: MusicNode,
    options: PlayerCreateOptions,
  ) {
    super();
    this.guildId = options.guildId;
    this.voiceChannelId = options.voiceChannelId;
    this.textChannelId = options.textChannelId;
    this.node = node;
    this.selfDeaf = options.selfDeaf ?? true;
    this.selfMute = options.selfMute ?? false;
    this.volume = options.volume ?? this.manager.config?.defaultVolume ?? 100;
  }

  get client() {
    return this.manager.client;
  }

  /**
   * Connect to Discord voice channel.
   */
  connect(): this {
    this.sendVoiceUpdate();
    return this;
  }

  private sendVoiceUpdate(): void {
    const guild = this.client.guilds.cache.get(this.guildId);
    if (!guild) {
      throw new Error(`Guild ${this.guildId} not found in client cache.`);
    }

    guild.shard.send({
      op: 4,
      d: {
        guild_id: this.guildId,
        channel_id: this.voiceChannelId,
        self_mute: this.selfMute,
        self_deaf: this.selfDeaf,
      },
    });
  }

  /**
   * Search for tracks on this player's node.
   */
  async search(query: string, source?: SearchPlatform): Promise<SearchResult> {
    const defaultSource = this.manager.config?.defaultSearchSource ?? 'youtube';
    const resolvedSource = source ?? defaultSource;

    let identifier = query;
    if (!/^https?:\/\//i.test(query)) {
      switch (resolvedSource) {
        case 'youtubemusic':
          identifier = `ytmsearch:${query}`;
          break;
        case 'soundcloud':
          identifier = `scsearch:${query}`;
          break;
        case 'spotify':
          identifier = `spsearch:${query}`;
          break;
        case 'applemusic':
          identifier = `amsearch:${query}`;
          break;
        case 'deezer':
          identifier = `dzsearch:${query}`;
          break;
        case 'youtube':
        default:
          identifier = `ytsearch:${query}`;
          break;
      }
    }

    return this.node.search(identifier);
  }

  /**
   * Play a track or resume current.
   */
  async play(
    track?: Track,
    options: { startTime?: number; endTime?: number; noReplace?: boolean } = {},
  ): Promise<this> {
    if (this.autoLeaveTimer) {
      clearTimeout(this.autoLeaveTimer);
      this.autoLeaveTimer = null;
    }

    const trackToPlay = track ?? this.queue.current ?? this.queue.next();
    if (!trackToPlay) {
      this.playing = false;
      return this;
    }

    this.queue.current = trackToPlay;

    await this.node.updatePlayer(
      this.guildId,
      {
        track: {
          encoded: trackToPlay.encoded,
          userData: trackToPlay.userData,
        },
        position: options.startTime ?? 0,
        volume: this.volume,
        paused: false,
      },
      options.noReplace ?? false,
    );

    this.playing = true;
    this.paused = false;
    return this;
  }

  /**
   * Pause or resume playback.
   */
  async pause(paused = true): Promise<this> {
    await this.node.updatePlayer(this.guildId, { paused });
    this.paused = paused;
    this.playing = !paused;
    this.emit('pause', paused);
    return this;
  }

  /**
   * Resume playback.
   */
  async resume(): Promise<this> {
    return this.pause(false);
  }

  /**
   * Stop playback and clear current track.
   */
  async stop(): Promise<this> {
    await this.node.updatePlayer(this.guildId, { track: { encoded: null } });
    this.playing = false;
    this.paused = false;
    this.position = 0;
    this.queue.current = null;
    return this;
  }

  /**
   * Skip the current track.
   */
  async skip(amount = 1): Promise<this> {
    if (amount > 1) {
      for (let i = 0; i < amount - 1; i++) {
        this.queue.tracks.shift();
      }
    }

    const next = this.queue.next();
    if (next) {
      await this.play(next);
    } else {
      await this.stop();
      this.handleQueueEnd();
    }
    return this;
  }

  /**
   * Seek to position in milliseconds.
   */
  async seek(positionMs: number): Promise<this> {
    await this.node.updatePlayer(this.guildId, { position: positionMs });
    this.position = positionMs;
    return this;
  }

  /**
   * Set player volume (0 - 1000, 100 is standard).
   */
  async setVolume(volume: number): Promise<this> {
    const clamped = Math.max(0, Math.min(1000, volume));
    await this.node.updatePlayer(this.guildId, { volume: clamped });
    this.volume = clamped;
    return this;
  }

  /**
   * Set playback loop mode ('none' | 'track' | 'queue').
   */
  setLoop(mode: LoopMode): this {
    this.loop = mode;
    return this;
  }

  /**
   * Apply audio filters (speed, pitch, equalizer, bassboost, etc.).
   */
  async setFilters(filters: FilterOptions): Promise<this> {
    this.filters = { ...this.filters, ...filters };
    await this.node.updatePlayer(this.guildId, { filters: this.filters });
    return this;
  }

  /**
   * Internal handler called when Lavalink/NodeLink signals track ended.
   */
  async handleTrackEnd(reason: string): Promise<void> {
    const finishedTrack = this.queue.current;
    this.emit('trackEnd', finishedTrack, reason);
    this.manager.emit('trackEnd', this, finishedTrack, reason);

    if (reason === 'replaced') return;

    if (this.loop === 'track' && finishedTrack) {
      await this.play(finishedTrack);
      return;
    }

    if (this.loop === 'queue' && finishedTrack) {
      this.queue.add(finishedTrack);
    }

    const nextTrack = this.queue.next();
    if (nextTrack) {
      await this.play(nextTrack);
    } else {
      this.playing = false;
      this.queue.current = null;
      this.handleQueueEnd();
    }
  }

  private handleQueueEnd(): void {
    this.emit('queueEnd');
    this.manager.emit('queueEnd', this);

    const autoLeave = this.manager.config?.autoLeaveOnEmpty ?? true;
    if (autoLeave) {
      const cooldown = this.manager.config?.autoLeaveCooldown ?? 60_000;
      this.autoLeaveTimer = setTimeout(() => {
        if (!this.playing && this.queue.isEmpty) {
          this.destroy();
        }
      }, cooldown);
    }
  }

  /**
   * Disconnect and destroy this player.
   */
  async destroy(): Promise<void> {
    if (this.autoLeaveTimer) {
      clearTimeout(this.autoLeaveTimer);
      this.autoLeaveTimer = null;
    }

    // Leave Discord voice channel
    const guild = this.client.guilds.cache.get(this.guildId);
    if (guild) {
      guild.shard.send({
        op: 4,
        d: {
          guild_id: this.guildId,
          channel_id: null,
          self_mute: false,
          self_deaf: false,
        },
      });
    }

    // Destroy on Node
    await this.node.destroyPlayer(this.guildId);
    this.manager.players.delete(this.guildId);
    this.emit('destroy');
  }
}
