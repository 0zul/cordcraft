import { EventEmitter } from 'node:events';
import { Collection } from 'discord.js';
import { MusicNode } from './MusicNode.js';
import { Player } from './Player.js';
import type {
  MusicConfig,
  MusicNodeOptions,
  PlayerCreateOptions,
  SearchPlatform,
  SearchResult,
} from './types.js';
import type { BotClient } from '../core/BotClient.js';

interface VoiceServerUpdatePayload {
  token: string;
  guild_id: string;
  endpoint: string;
}

interface VoiceStateUpdatePayload {
  guild_id: string;
  user_id: string;
  session_id: string;
  channel_id: string | null;
}

export class MusicManager extends EventEmitter {
  public readonly nodes = new Collection<string, MusicNode>();
  public readonly players = new Collection<string, Player>();
  public readonly config?: MusicConfig;

  private voiceServers = new Map<string, VoiceServerUpdatePayload>();
  private voiceStates = new Map<string, VoiceStateUpdatePayload>();

  constructor(
    public readonly client: BotClient,
    config?: MusicConfig,
  ) {
    super();
    this.config = config;

    if (config?.nodes) {
      for (const nodeOpts of config.nodes) {
        this.addNode(nodeOpts);
      }
    }

    this.setupVoicePacketDispatcher();
  }

  addNode(options: MusicNodeOptions): MusicNode {
    if (this.nodes.has(options.name)) {
      this.client.logger.warn(`[Music] Node with name "${options.name}" already exists.`);
      return this.nodes.get(options.name)!;
    }

    const node = new MusicNode(this, options);
    this.nodes.set(options.name, node);
    return node;
  }

  removeNode(name: string): boolean {
    const node = this.nodes.get(name);
    if (!node) return false;
    node.disconnect();
    return this.nodes.delete(name);
  }

  getBestNode(): MusicNode {
    const connectedNodes = Array.from(this.nodes.values()).filter((n) => n.connected);
    if (connectedNodes.length === 0) {
      throw new Error('No Lavalink / NodeLink voice nodes are currently connected.');
    }

    return connectedNodes.reduce((best, curr) => (curr.penalty < best.penalty ? curr : best));
  }

  /**
   * Connect all configured Lavalink / NodeLink nodes.
   */
  connectAll(): void {
    for (const node of this.nodes.values()) {
      node.connect();
    }
  }

  /**
   * Disconnect all nodes and players.
   */
  disconnectAll(): void {
    for (const player of this.players.values()) {
      player.destroy().catch(() => {});
    }
    for (const node of this.nodes.values()) {
      node.disconnect();
    }
  }

  /**
   * Create or retrieve a Player for a Discord guild.
   */
  createPlayer(options: PlayerCreateOptions): Player {
    let player = this.players.get(options.guildId);
    if (player) {
      player.voiceChannelId = options.voiceChannelId;
      if (options.textChannelId) player.textChannelId = options.textChannelId;
      return player;
    }

    const node = options.nodeName ? this.nodes.get(options.nodeName) : this.getBestNode();
    if (!node) {
      throw new Error(`Music node "${options.nodeName ?? 'default'}" not found or available.`);
    }

    player = new Player(this, node, options);
    this.players.set(options.guildId, player);
    player.connect();
    return player;
  }

  getPlayer(guildId: string): Player | undefined {
    return this.players.get(guildId);
  }

  async destroyPlayer(guildId: string): Promise<void> {
    const player = this.players.get(guildId);
    if (player) {
      await player.destroy();
    }
  }

  /**
   * Search across best available music node.
   */
  async search(
    query: string,
    options?: { nodeName?: string; source?: SearchPlatform },
  ): Promise<SearchResult> {
    const node = options?.nodeName ? this.nodes.get(options.nodeName) : this.getBestNode();
    if (!node) {
      throw new Error('No music voice node available to execute search.');
    }

    const defaultSource = this.config?.defaultSearchSource ?? 'youtube';
    const source = options?.source ?? defaultSource;

    let identifier = query;
    if (!/^https?:\/\//i.test(query)) {
      switch (source) {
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

    return node.search(identifier);
  }

  private setupVoicePacketDispatcher(): void {
    this.client.on('raw', async (packet: { t: string; d: any }) => {
      if (packet.t === 'VOICE_SERVER_UPDATE') {
        const data = packet.d as VoiceServerUpdatePayload;
        this.voiceServers.set(data.guild_id, data);
        await this.checkAndForwardVoiceCredentials(data.guild_id);
      } else if (packet.t === 'VOICE_STATE_UPDATE') {
        const data = packet.d as VoiceStateUpdatePayload;
        // Only track our bot's own voice state
        if (data.user_id === this.client.user?.id) {
          this.voiceStates.set(data.guild_id, data);
          await this.checkAndForwardVoiceCredentials(data.guild_id);
        }
      }
    });
  }

  private async checkAndForwardVoiceCredentials(guildId: string): Promise<void> {
    const server = this.voiceServers.get(guildId);
    const state = this.voiceStates.get(guildId);

    if (server && state) {
      const player = this.players.get(guildId);
      if (player && player.node.sessionId) {
        try {
          await player.node.updatePlayer(guildId, {
            voice: {
              token: server.token,
              endpoint: server.endpoint,
              sessionId: state.session_id,
            },
          });
          this.client.logger.debug(
            `[Music] Forwarded voice credentials for guild ${guildId} to node "${player.node.name}"`,
          );
        } catch (err) {
          this.client.logger.error(
            `[Music] Failed to forward voice credentials for guild ${guildId}:`,
            err,
          );
        }
      }
    }
  }
}
