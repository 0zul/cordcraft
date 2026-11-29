import { EventEmitter } from 'node:events';
import type { BotClient } from '../core/BotClient.js';
import type { IPCMessage, ShardInfo } from './types.js';

export interface IIPCTransport {
  send(message: IPCMessage): void;
  on(event: 'message', listener: (message: IPCMessage) => void): this;
  removeListener(event: 'message', listener: (message: IPCMessage) => void): this;
}

export class ShardIPC extends EventEmitter {
  private transport?: IIPCTransport;
  private pendingRequests = new Map<
    string,
    { resolve: (value: any) => void; reject: (reason: any) => void; timeout: any }
  >();
  private customHandlers = new Map<string, Set<(data: any) => void>>();

  constructor(
    private readonly client?: BotClient,
    customTransport?: IIPCTransport
  ) {
    super();

    if (customTransport) {
      this.transport = customTransport;
    } else if (typeof process !== 'undefined' && typeof process.send === 'function') {
      this.transport = {
        send: (msg) => process.send?.(msg),
        on: (evt, listener) => {
          process.on(evt, listener);
          return this.transport!;
        },
        removeListener: (evt, listener) => {
          process.removeListener(evt, listener);
          return this.transport!;
        },
      };
    }

    if (this.transport) {
      this.transport.on('message', (msg) => this.handleMessage(msg));
    }
  }

  get isEnabled(): boolean {
    return this.transport !== undefined;
  }

  get shardId(): number {
    return this.client?.shard?.ids?.[0] ?? 0;
  }

  get totalShards(): number {
    return this.client?.shard?.count ?? 1;
  }

  /**
   * Broadcast an event and payload to all shards across the cluster.
   */
  broadcast<T = any>(event: string, payload: T): void {
    const message: IPCMessage<T> = {
      id: this.generateId(),
      type: 'BROADCAST',
      sourceShardId: this.shardId,
      event,
      payload,
    };
    this.send(message);
  }

  /**
   * Send a direct message to a specific shard.
   */
  sendTo<T = any>(targetShardId: number, event: string, payload: T): void {
    const message: IPCMessage<T> = {
      id: this.generateId(),
      type: 'CUSTOM_MESSAGE',
      sourceShardId: this.shardId,
      targetShardId,
      event,
      payload,
    };
    this.send(message);
  }

  /**
   * Listen to cross-shard broadcast or direct messages.
   */
  onEvent<T = any>(event: string, handler: (payload: T) => void): () => void {
    let handlers = this.customHandlers.get(event);
    if (!handlers) {
      handlers = new Set();
      this.customHandlers.set(event, handlers);
    }
    handlers.add(handler);
    return () => handlers?.delete(handler);
  }

  /**
   * Evaluate a function or script across all shards and return an array of results.
   */
  async broadcastEval<T = any>(
    fnOrScript: string | ((client: BotClient) => T | Promise<T>),
    timeoutMs = 10_000
  ): Promise<T[]> {
    if (!this.transport) {
      // Standalone mode: evaluate locally on this client
      if (typeof fnOrScript === 'function') {
        const result = await fnOrScript(this.client!);
        return [result];
      } else {
        const fn = new Function('client', `return (${fnOrScript})(client)`);
        const result = await fn(this.client!);
        return [result];
      }
    }

    const script = typeof fnOrScript === 'function' ? fnOrScript.toString() : fnOrScript;
    const id = this.generateId();

    return new Promise<T[]>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`broadcastEval timed out after ${timeoutMs}ms (Request ID: ${id})`));
      }, timeoutMs);

      this.pendingRequests.set(id, { resolve, reject, timeout });

      const message: IPCMessage<{ script: string }> = {
        id,
        type: 'EVAL_REQUEST',
        sourceShardId: this.shardId,
        payload: { script },
      };
      this.send(message);
    });
  }

  /**
   * Get diagnostics for this shard.
   */
  getInfo(): ShardInfo {
    return {
      id: this.shardId,
      totalShards: this.totalShards,
      status: this.client?.ws?.status === 0 ? 'ready' : 'connecting',
      ping: this.client?.ws?.ping ?? -1,
      guilds: this.client?.guilds?.cache?.size ?? 0,
      users: this.client?.users?.cache?.size ?? 0,
      uptime: Math.floor(process.uptime()),
    };
  }

  private send(message: IPCMessage): void {
    if (this.transport) {
      this.transport.send(message);
    }
  }

  private async handleMessage(msg: IPCMessage): Promise<void> {
    if (!msg || typeof msg !== 'object') return;

    // 1. Handle response to a previous request from this shard
    if (msg.type === 'EVAL_RESPONSE' && this.pendingRequests.has(msg.id)) {
      const { resolve, reject, timeout } = this.pendingRequests.get(msg.id)!;
      clearTimeout(timeout);
      this.pendingRequests.delete(msg.id);

      if (msg.error) {
        reject(new Error(msg.error));
      } else {
        resolve(msg.payload);
      }
      return;
    }

    // 2. Handle EVAL_REQUEST from master coordinator
    if (msg.type === 'EVAL_REQUEST') {
      try {
        const script = msg.payload?.script;
        let result: any;
        if (script) {
          const fn = new Function('client', `return (${script})(client)`);
          result = await fn(this.client);
        }
        this.send({
          id: msg.id,
          type: 'EVAL_RESPONSE',
          sourceShardId: this.shardId,
          targetShardId: msg.sourceShardId,
          payload: result,
        });
      } catch (err: any) {
        this.send({
          id: msg.id,
          type: 'EVAL_RESPONSE',
          sourceShardId: this.shardId,
          targetShardId: msg.sourceShardId,
          error: err?.message ?? String(err),
        });
      }
      return;
    }

    // 3. Handle BROADCAST and CUSTOM_MESSAGE
    if (msg.type === 'BROADCAST' || msg.type === 'CUSTOM_MESSAGE') {
      if (msg.event) {
        const handlers = this.customHandlers.get(msg.event);
        if (handlers) {
          for (const handler of handlers) {
            try {
              handler(msg.payload);
            } catch (err) {
              this.client?.logger?.error?.(err, `Error in IPC event handler for '${msg.event}'`);
            }
          }
        }
        this.emit(msg.event, msg.payload);
      }
    }
  }

  private generateId(): string {
    return `ipc_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
