export type MusicServerType = 'lavalink' | 'nodelink';

export type SearchPlatform =
  | 'youtube'
  | 'youtubemusic'
  | 'soundcloud'
  | 'spotify'
  | 'applemusic'
  | 'deezer'
  | 'local';

export type LoopMode = 'none' | 'track' | 'queue';

export interface MusicNodeOptions {
  /** Identifier name for this node (e.g., 'Primary-Lavalink' or 'NodeLink-1') */
  name: string;
  /** Hostname or IP address */
  host: string;
  /** Port (default 2333) */
  port: number;
  /** Server password */
  password: string;
  /** Use SSL/TLS (wss:// and https://). Default: false */
  secure?: boolean;
  /** Server engine type: 'lavalink' or 'nodelink'. Default: 'lavalink' */
  serverType?: MusicServerType;
  /** Protocol version. Default: 'v4' */
  version?: 'v4' | 'v3';
  /** Max reconnection attempts. Default: 10 */
  retryAmount?: number;
  /** Reconnection delay in milliseconds. Default: 5000 */
  retryDelay?: number;
}

export interface TrackInfo {
  identifier: string;
  isSeekable: boolean;
  author: string;
  length: number;
  isStream: boolean;
  position: number;
  title: string;
  uri?: string;
  artworkUrl?: string;
  isrc?: string;
  sourceName: string;
}

export interface Track {
  encoded: string;
  info: TrackInfo;
  pluginInfo?: Record<string, unknown>;
  userData?: Record<string, unknown>;
}

export interface PlaylistInfo {
  name: string;
  selectedTrack?: number;
}

export interface SearchResult {
  loadType: 'track' | 'playlist' | 'search' | 'empty' | 'error';
  data: Track | Track[] | { info: PlaylistInfo; tracks: Track[] };
  exception?: {
    message: string;
    severity: string;
    cause?: string;
  };
}

export interface MusicNodeMemoryStats {
  free: number;
  used: number;
  allocated: number;
  reservable: number;
}

export interface MusicNodeCpuStats {
  cores: number;
  systemLoad: number;
  lavalinkLoad: number;
}

export interface MusicNodeStats {
  players: number;
  playingPlayers: number;
  uptime: number;
  memory: MusicNodeMemoryStats;
  cpu: MusicNodeCpuStats;
}

export interface EqualizerBand {
  band: number; // 0 to 14
  gain: number; // -0.25 to 1.0
}

export interface TimescaleOptions {
  speed?: number; // 0.0 to 5.0
  pitch?: number; // 0.0 to 5.0
  rate?: number; // 0.0 to 5.0
}

export interface FilterOptions {
  volume?: number;
  equalizer?: EqualizerBand[];
  timescale?: TimescaleOptions;
  karaoke?: {
    level?: number;
    monoLevel?: number;
    filterBand?: number;
    filterWidth?: number;
  };
  tremolo?: {
    frequency?: number;
    depth?: number;
  };
  vibrato?: {
    frequency?: number;
    depth?: number;
  };
  rotation?: {
    rotationHz?: number;
  };
  distortion?: {
    sinOffset?: number;
    sinScale?: number;
    cosOffset?: number;
    cosScale?: number;
    tanOffset?: number;
    tanScale?: number;
    offset?: number;
    scale?: number;
  };
}

export interface MusicConfig {
  /** Configured Lavalink / NodeLink server nodes */
  nodes: MusicNodeOptions[];
  /** Default search platform prefix. Default: 'youtube' */
  defaultSearchSource?: SearchPlatform;
  /** Automatically disconnect from voice when queue ends and voice channel is empty */
  autoLeaveOnEmpty?: boolean;
  /** Time in milliseconds to wait before leaving an empty voice channel. Default: 60000 */
  autoLeaveCooldown?: number;
  /** Default playback volume (0-1000). Default: 100 */
  defaultVolume?: number;
}

export interface PlayerCreateOptions {
  guildId: string;
  voiceChannelId: string;
  textChannelId?: string;
  selfDeaf?: boolean;
  selfMute?: boolean;
  volume?: number;
  nodeName?: string;
}
