import WebSocket from 'ws';
import { EventEmitter } from 'node:events';
import type {
  MusicNodeOptions,
  MusicNodeStats,
  MusicServerType,
  SearchResult,
} from './types.js';
import type { MusicManager } from './MusicManager.js';

export class MusicNode extends EventEmitter {
  public readonly name: string;
  public readonly host: string;
  public readonly port: number;
  public readonly password: string;
  public readonly secure: boolean;
  public readonly serverType: MusicServerType;
  public readonly version: 'v4' | 'v3';

  public sessionId: string | null = null;
  public connected = false;
  public stats: MusicNodeStats | null = null;

  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private reconnectTimeout: any = null;
  private readonly maxReconnectAttempts: number;
  private readonly reconnectDelay: number;

  constructor(
    public readonly manager: MusicManager,
    options: MusicNodeOptions,
  ) {
    super();
    this.name = options.name;
    this.host = options.host;
    this.port = options.port;
    this.password = options.password;
    this.secure = options.secure ?? false;
    this.serverType = options.serverType ?? 'lavalink';
    this.version = options.version ?? 'v4';
    this.maxReconnectAttempts = options.retryAmount ?? 10;
    this.reconnectDelay = options.retryDelay ?? 5000;
  }

  get httpUrl(): string {
    return `http${this.secure ? 's' : ''}://${this.host}:${this.port}/${this.version}`;
  }

  get wsUrl(): string {
    return `ws${this.secure ? 's' : ''}://${this.host}:${this.port}/${this.version}/websocket`;
  }

  get penalty(): number {
    if (!this.connected || !this.stats) return Infinity;
    let score = 0;
    // CPU load penalty
    score += Math.round(this.stats.cpu.systemLoad * 100);
    // Player count penalty
    score += this.stats.playingPlayers * 10;
    return score;
  }

  connect(): void {
    if (this.connected || this.ws) return;

    const clientId = this.manager.client.user?.id;
    if (!clientId) {
      throw new Error('Bot client must be logged in before connecting to music nodes.');
    }

    const headers: Record<string, string> = {
      Authorization: this.password,
      'User-Id': clientId,
      'Client-Name': `CordCraft (${this.serverType})`,
    };

    if (this.sessionId) {
      headers['Session-Id'] = this.sessionId;
    }

    this.ws = new WebSocket(this.wsUrl, { headers });

    this.ws.on('open', () => {
      this.connected = true;
      this.reconnectAttempts = 0;
      this.manager.client.logger.info(
        `[Music] Connected to ${this.serverType.toUpperCase()} node "${this.name}" (${this.host}:${this.port})`,
      );
      this.emit('connect');
      this.manager.emit('nodeConnect', this);
    });

    this.ws.on('message', (data: WebSocket.RawData) => {
      try {
        const payload = JSON.parse(data.toString());
        this.handleMessage(payload);
      } catch (err) {
        this.manager.client.logger.error(`[Music] Error parsing node message:`, err);
      }
    });

    this.ws.on('error', (err) => {
      this.manager.client.logger.error(`[Music] Node "${this.name}" error:`, err);
      this.emit('error', err);
      this.manager.emit('nodeError', this, err);
    });

    this.ws.on('close', (code, reason) => {
      this.connected = false;
      this.ws = null;
      this.manager.client.logger.warn(
        `[Music] Node "${this.name}" disconnected (Code: ${code}, Reason: ${reason.toString() || 'none'})`,
      );
      this.emit('disconnect', code, reason.toString());
      this.manager.emit('nodeDisconnect', this, code, reason.toString());
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.manager.client.logger.error(
        `[Music] Node "${this.name}" reached max reconnection attempts (${this.maxReconnectAttempts}).`,
      );
      return;
    }

    this.reconnectAttempts++;
    this.manager.client.logger.info(
      `[Music] Reconnecting to node "${this.name}" in ${this.reconnectDelay / 1000}s (Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`,
    );

    this.reconnectTimeout = setTimeout(() => {
      this.connect();
    }, this.reconnectDelay);
  }

  disconnect(): void {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
      this.ws = null;
    }

    this.connected = false;
  }

  private handleMessage(payload: any): void {
    switch (payload.op) {
      case 'ready':
        this.sessionId = payload.sessionId;
        this.manager.client.logger.debug(
          `[Music] Node "${this.name}" session established: ${this.sessionId}`,
        );
        break;

      case 'stats':
        this.stats = payload;
        break;

      case 'playerUpdate': {
        const player = this.manager.players.get(payload.guildId);
        if (player) {
          player.position = payload.state.position ?? player.position;
          player.ping = payload.state.ping ?? -1;
          player.connected = payload.state.connected ?? true;
        }
        break;
      }

      case 'event':
        this.handleEvent(payload);
        break;
    }
  }

  private handleEvent(payload: any): void {
    const player = this.manager.players.get(payload.guildId);
    if (!player) return;

    switch (payload.type) {
      case 'TrackStartEvent':
        player.playing = true;
        player.paused = false;
        player.emit('trackStart', player.queue.current);
        this.manager.emit('trackStart', player, player.queue.current);
        break;

      case 'TrackEndEvent':
        player.handleTrackEnd(payload.reason);
        break;

      case 'TrackExceptionEvent':
        player.emit('trackException', player.queue.current, payload.exception);
        this.manager.emit('trackException', player, player.queue.current, payload.exception);
        player.skip();
        break;

      case 'TrackStuckEvent':
        player.emit('trackStuck', player.queue.current, payload.thresholdMs);
        this.manager.emit('trackStuck', player, player.queue.current, payload.thresholdMs);
        player.skip();
        break;

      case 'WebSocketClosedEvent':
        player.emit('voiceClosed', payload.code, payload.reason);
        break;
    }
  }

  /**
   * Search for tracks on Lavalink / NodeLink.
   */
  async search(identifier: string): Promise<SearchResult> {
    const url = `${this.httpUrl}/loadtracks?identifier=${encodeURIComponent(identifier)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: this.password,
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to load tracks from node "${this.name}": ${res.statusText}`);
    }

    return (await res.json()) as SearchResult;
  }

  /**
   * Update the player state or send voice credentials to Lavalink / NodeLink.
   */
  async updatePlayer(guildId: string, data: Record<string, unknown>, noReplace = false): Promise<any> {
    if (!this.sessionId) {
      throw new Error(`Node "${this.name}" has no active session.`);
    }

    const url = `${this.httpUrl}/sessions/${this.sessionId}/players/${guildId}?noReplace=${noReplace}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: this.password,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Failed to update player on node "${this.name}": ${errorText}`);
    }

    return await res.json();
  }

  /**
   * Destroys a player on the Lavalink / NodeLink node.
   */
  async destroyPlayer(guildId: string): Promise<void> {
    if (!this.sessionId) return;
    const url = `${this.httpUrl}/sessions/${this.sessionId}/players/${guildId}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: this.password,
      },
    }).catch(() => {});
  }
}
