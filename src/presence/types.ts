import type {
  ActivitiesOptions,
  ActivityType,
  PresenceStatusData,
} from 'discord.js';
import type { BotClient } from '../core/BotClient.js';

export type PresenceStatus = PresenceStatusData;

export interface PresenceActivity {
  /** Activity text (or label for Custom status) */
  name: string;
  /** Discord ActivityType (Playing, Streaming, Listening, Watching, Custom, Competing) */
  type?: ActivityType;
  /** Custom status text (used when type === ActivityType.Custom) */
  state?: string;
  /** Stream URL (required by Discord when type === ActivityType.Streaming; Twitch or YouTube) */
  url?: string;
}

export interface PresenceState {
  status?: PresenceStatus;
  afk?: boolean;
  activities?: PresenceActivity[];
  shardId?: number | number[];
}

export interface ActivityHelperOptions {
  /** Bot online status (defaults to current status or 'online') */
  status?: PresenceStatus;
  /** Mark client as AFK */
  afk?: boolean;
  /** Optional shard ID(s) to target */
  shardId?: number | number[];
  /** Whether to save this presence via the persistence adapter (default: true) */
  persist?: boolean;
  /** Whether setting this presence should stop any active rotation (default: true) */
  stopRotation?: boolean;
}

export interface CustomActivityOptions extends ActivityHelperOptions {
  /**
   * Optional Unicode emoji prefix helper (e.g. `'✨'` or `'🎵'`).
   * Cleanly prepends `${emoji} ${state}` if `state` does not already start with it.
   */
  emoji?: string;
  /** Internal Discord activity name for Custom status (defaults to `'Custom Status'`) */
  name?: string;
}

export type PresenceTemplateVariable =
  | string
  | number
  | ((client: BotClient) => string | number | Promise<string | number>);

export type PresenceRotationEntry =
  | PresenceState
  | ((client: BotClient) => PresenceState | Promise<PresenceState>);

export interface PresenceRotationOptions {
  /** Interval between presence rotations in milliseconds (default: 30_000) */
  intervalMs?: number;
  /** Randomize rotation order instead of sequential cycling (default: false) */
  shuffle?: boolean;
  /** Apply the first entry immediately if the client is ready (default: true) */
  immediate?: boolean;
  /** Additional template variables available as `{key}` in activity `name` and `state` */
  variables?: Record<string, PresenceTemplateVariable>;
}

/**
 * Optional persistence hook so custom presence survives restarts, reconnects, and shard resumes.
 */
export interface PresencePersistenceAdapter {
  save: (state: PresenceState) => Promise<void> | void;
  load: () => Promise<PresenceState | null | undefined> | PresenceState | null | undefined;
  clear?: () => Promise<void> | void;
}

export interface PresenceManagerConfig {
  /** Initial static presence to apply when the bot becomes ready */
  initial?: PresenceState;
  /** Optional status rotation configuration */
  rotation?: {
    entries: PresenceRotationEntry[];
  } & PresenceRotationOptions;
  /** Optional persistence adapter to save/restore custom presence across reconnects & restarts */
  persistence?: PresencePersistenceAdapter;
  /** Custom template variables available across all presence strings */
  variables?: Record<string, PresenceTemplateVariable>;
  /** Automatically re-apply saved/current presence on `shardResume` (default: true) */
  restoreOnResume?: boolean;
}

export type ResolvedActivities = ActivitiesOptions[];
