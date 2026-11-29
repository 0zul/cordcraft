export type IPCMessageType =
  | 'BROADCAST'
  | 'EVAL_REQUEST'
  | 'EVAL_RESPONSE'
  | 'CUSTOM_MESSAGE'
  | 'HEARTBEAT';

export interface IPCMessage<T = any> {
  id: string;
  type: IPCMessageType;
  sourceShardId?: number;
  targetShardId?: number; // undefined means all shards / broadcast
  event?: string;
  payload?: T;
  error?: string;
}

export interface ShardInfo {
  id: number;
  totalShards: number;
  status: 'ready' | 'connecting' | 'disconnected';
  ping: number;
  guilds: number;
  users: number;
  uptime: number;
}

export interface ShardingCoordinatorOptions {
  totalShards?: number | 'auto';
  mode?: 'process' | 'worker';
  respawn?: boolean;
}
