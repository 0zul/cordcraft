import type { Identifiable, KeyValueStore, Repository } from '../types.js';

export interface DatabaseAdapter {
  readonly driver: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;

  getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType>;
  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V>;
  getRawClient<Client = unknown>(): Client;
}

export abstract class BaseAdapter implements DatabaseAdapter {
  abstract readonly driver: string;
  protected connected = false;

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;

  isConnected(): boolean {
    return this.connected;
  }

  abstract getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType>;
  abstract getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V>;
  abstract getRawClient<Client = unknown>(): Client;
}
