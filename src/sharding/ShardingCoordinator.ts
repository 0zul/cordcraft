import { EventEmitter } from 'node:events';
import type { IPCMessage } from './types.js';

export interface IShardProcess {
  id: number;
  send(message: any): void;
  on(event: 'message', listener: (message: any) => void): any;
  removeListener(event: 'message', listener: (message: any) => void): any;
}

export class ShardingCoordinator extends EventEmitter {
  private shards = new Map<number, IShardProcess>();
  private pendingEvals = new Map<
    string,
    {
      sourceShardId?: number;
      responses: Map<number, any>;
      errors: Map<number, string>;
      expectedCount: number;
      resolve?: (results: any[]) => void;
      reject?: (err: any) => void;
    }
  >();

  registerShard(shard: IShardProcess): void {
    this.shards.set(shard.id, shard);
    shard.on('message', (msg: any) => this.handleShardMessage(shard.id, msg));
  }

  unregisterShard(shardId: number): void {
    this.shards.delete(shardId);
  }

  get totalShards(): number {
    return this.shards.size;
  }

  broadcast(event: string, payload: any): void {
    const msg: IPCMessage = {
      id: `coord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: 'BROADCAST',
      event,
      payload,
    };
    for (const shard of this.shards.values()) {
      shard.send(msg);
    }
  }

  async evalAll<T = any>(script: string, timeoutMs = 10_000): Promise<T[]> {
    const evalId = `coord_eval_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const expectedCount = this.shards.size;

    if (expectedCount === 0) return [];

    return new Promise<T[]>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingEvals.delete(evalId);
        reject(new Error(`evalAll timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingEvals.set(evalId, {
        responses: new Map(),
        errors: new Map(),
        expectedCount,
        resolve: (results) => {
          clearTimeout(timeout);
          resolve(results);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        },
      });

      const msg: IPCMessage = {
        id: evalId,
        type: 'EVAL_REQUEST',
        payload: { script },
      };

      for (const shard of this.shards.values()) {
        shard.send(msg);
      }
    });
  }

  private handleShardMessage(fromShardId: number, msg: IPCMessage): void {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'BROADCAST') {
      // Fan out to all other shards
      for (const [id, shard] of this.shards.entries()) {
        if (id !== fromShardId) {
          shard.send(msg);
        }
      }
      this.emit('broadcast', msg);
      return;
    }

    if (msg.type === 'CUSTOM_MESSAGE') {
      // Direct message to specific shard
      if (msg.targetShardId !== undefined) {
        const target = this.shards.get(msg.targetShardId);
        if (target) {
          target.send(msg);
        }
      }
      return;
    }

    if (msg.type === 'EVAL_REQUEST') {
      // Shard initiated an eval across all shards
      const expectedCount = this.shards.size;
      const subEvalId = `sub_${msg.id}`;

      this.pendingEvals.set(subEvalId, {
        sourceShardId: fromShardId,
        responses: new Map(),
        errors: new Map(),
        expectedCount,
      });

      const forwardMsg: IPCMessage = {
        id: subEvalId,
        type: 'EVAL_REQUEST',
        sourceShardId: fromShardId,
        payload: msg.payload,
      };

      for (const shard of this.shards.values()) {
        shard.send(forwardMsg);
      }
      return;
    }

    if (msg.type === 'EVAL_RESPONSE') {
      // Response from a shard for an eval request
      const pending = this.pendingEvals.get(msg.id);
      if (!pending) return;

      if (msg.error) {
        pending.errors.set(fromShardId, msg.error);
      } else {
        pending.responses.set(fromShardId, msg.payload);
      }

      if (pending.responses.size + pending.errors.size >= pending.expectedCount) {
        this.pendingEvals.delete(msg.id);
        const sortedResults = Array.from(this.shards.keys())
          .sort((a, b) => a - b)
          .map((id) => pending.responses.get(id));

        if (pending.sourceShardId !== undefined) {
          // Send back to initiating shard
          const origShard = this.shards.get(pending.sourceShardId);
          if (origShard) {
            origShard.send({
              id: msg.id.replace('sub_', ''),
              type: 'EVAL_RESPONSE',
              payload: sortedResults,
              error: pending.errors.size > 0 ? Array.from(pending.errors.values()).join('; ') : undefined,
            });
          }
        } else if (pending.resolve) {
          // Initiated by coordinator
          if (pending.errors.size > 0 && pending.reject) {
            pending.reject(new Error(Array.from(pending.errors.values()).join('; ')));
          } else {
            pending.resolve(sortedResults);
          }
        }
      }
    }
  }
}
