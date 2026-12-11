import type { MongoClient, Db, Collection } from 'mongodb';
import { BaseAdapter } from './BaseAdapter.js';
import type {
  Filter,
  FindOptions,
  Identifiable,
  KeyValueStore,
  MongoConfig,
  Repository,
} from '../types.js';

function transformFilter(filter?: Filter<any>): Record<string, any> {
  if (!filter || Object.keys(filter).length === 0) return {};
  const query: Record<string, any> = {};

  for (const [key, condition] of Object.entries(filter)) {
    const targetKey = key === 'id' ? '_id' : key;

    if (condition !== null && typeof condition === 'object' && !Array.isArray(condition)) {
      const op = condition as any;
      const mongoOp: Record<string, any> = {};

      if ('$eq' in op) mongoOp.$eq = op.$eq;
      if ('$ne' in op) mongoOp.$ne = op.$ne;
      if ('$gt' in op) mongoOp.$gt = op.$gt;
      if ('$gte' in op) mongoOp.$gte = op.$gte;
      if ('$lt' in op) mongoOp.$lt = op.$lt;
      if ('$lte' in op) mongoOp.$lte = op.$lte;
      if ('$in' in op) mongoOp.$in = op.$in;
      if ('$nin' in op) mongoOp.$nin = op.$nin;
      if ('$like' in op && typeof op.$like === 'string') {
        const regexStr = op.$like.replace(/%/g, '.*').replace(/_/g, '.');
        mongoOp.$regex = new RegExp(`^${regexStr}$`, 'i');
      }

      query[targetKey] = mongoOp;
    } else {
      query[targetKey] = condition;
    }
  }

  return query;
}

function normalizeDoc<T>(doc: any): T {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest } as T;
}

export class MongoRepository<T extends Identifiable, IdType = string | number>
  implements Repository<T, IdType>
{
  private collection: Collection;

  constructor(
    private readonly db: Db,
    public readonly tableName: string,
  ) {
    this.collection = this.db.collection(tableName);
  }

  async findById(id: IdType): Promise<T | null> {
    const doc = await this.collection.findOne({
      $or: [{ _id: id as any }, { id: id as any }],
    });
    return doc ? normalizeDoc<T>(doc) : null;
  }

  async findOne(filter: Filter<T>): Promise<T | null> {
    const query = transformFilter(filter);
    const doc = await this.collection.findOne(query);
    return doc ? normalizeDoc<T>(doc) : null;
  }

  async find(filter?: Filter<T>, options?: FindOptions<T>): Promise<T[]> {
    const query = transformFilter(filter);
    let cursor = this.collection.find(query);

    if (options?.sort) {
      const sortDoc: Record<string, 1 | -1> = {};
      for (const [key, order] of Object.entries(options.sort)) {
        const sortField = key === 'id' ? '_id' : key;
        sortDoc[sortField] = String(order).toLowerCase() === 'desc' ? -1 : 1;
      }
      cursor = cursor.sort(sortDoc);
    }

    if (options?.skip && options.skip > 0) {
      cursor = cursor.skip(options.skip);
    }

    if (options?.limit && options.limit > 0) {
      cursor = cursor.limit(options.limit);
    }

    const docs = await cursor.toArray();
    return docs.map((d) => normalizeDoc<T>(d));
  }

  async create(data: T): Promise<T> {
    const id = (data.id ?? crypto.randomUUID()) as any;
    const doc = { ...data, _id: id, id };
    await this.collection.insertOne(doc);
    return normalizeDoc<T>(doc);
  }

  async createMany(items: T[]): Promise<T[]> {
    if (items.length === 0) return [];
    const docs = items.map((item) => {
      const id = (item.id ?? crypto.randomUUID()) as any;
      return { ...item, _id: id, id };
    });
    await this.collection.insertMany(docs);
    return docs.map((d) => normalizeDoc<T>(d));
  }

  async update(filter: Filter<T>, updateData: Partial<T>): Promise<number> {
    const query = transformFilter(filter);
    const { id, _id, ...safeUpdate } = updateData as any;
    const res = await this.collection.updateMany(query, { $set: safeUpdate });
    return res.modifiedCount;
  }

  async updateById(id: IdType, updateData: Partial<T>): Promise<T | null> {
    const { id: _, _id: __, ...safeUpdate } = updateData as any;
    const res = await this.collection.findOneAndUpdate(
      { $or: [{ _id: id as any }, { id: id as any }] },
      { $set: safeUpdate },
      { returnDocument: 'after' },
    );
    return res ? normalizeDoc<T>(res) : null;
  }

  async upsert(id: IdType, data: Partial<T> & Record<string, any>): Promise<T> {
    const { id: _, _id: __, ...rest } = data;
    const doc = { ...rest, _id: id as any, id };
    await this.collection.updateOne(
      { $or: [{ _id: id as any }, { id: id as any }] },
      { $set: doc },
      { upsert: true },
    );
    return doc as unknown as T;
  }

  async delete(filter: Filter<T>): Promise<number> {
    const query = transformFilter(filter);
    const res = await this.collection.deleteMany(query);
    return res.deletedCount;
  }

  async deleteById(id: IdType): Promise<boolean> {
    const res = await this.collection.deleteOne({
      $or: [{ _id: id as any }, { id: id as any }],
    });
    return res.deletedCount > 0;
  }

  async count(filter?: Filter<T>): Promise<number> {
    const query = transformFilter(filter);
    return this.collection.countDocuments(query);
  }

  raw<RawClient>(): RawClient {
    return this.collection as unknown as RawClient;
  }
}

export class MongoKeyValueStore<V = unknown> implements KeyValueStore<V> {
  private collection: Collection;
  private indexCreated = false;

  constructor(
    private readonly db: Db,
    public readonly namespace: string,
  ) {
    const colName = `kv_${namespace.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    this.collection = this.db.collection(colName);
  }

  private async ensureIndex(): Promise<void> {
    if (this.indexCreated) return;
    await this.collection.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0, sparse: true },
    );
    this.indexCreated = true;
  }

  async get(key: string): Promise<V | null> {
    await this.ensureIndex();
    const doc = await this.collection.findOne({ _id: key as any });
    if (!doc) return null;
    if (doc.expiresAt && doc.expiresAt <= new Date()) {
      await this.delete(key);
      return null;
    }
    return doc.value as V;
  }

  async getOrDefault(key: string, defaultValue: V): Promise<V> {
    const val = await this.get(key);
    return val !== null ? val : defaultValue;
  }

  async set(key: string, value: V, ttlSeconds?: number): Promise<void> {
    await this.ensureIndex();
    const expiresAt = ttlSeconds ? new Date(Date.now() + ttlSeconds * 1000) : null;
    await this.collection.updateOne(
      { _id: key as any },
      { $set: { value, expiresAt } },
      { upsert: true },
    );
  }

  async delete(key: string): Promise<boolean> {
    const res = await this.collection.deleteOne({ _id: key as any });
    return res.deletedCount > 0;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }

  async all(): Promise<Record<string, V>> {
    await this.ensureIndex();
    const docs = await this.collection.find({}).toArray();
    const result: Record<string, V> = {};
    const now = new Date();

    for (const doc of docs) {
      if (doc.expiresAt && doc.expiresAt <= now) continue;
      result[String(doc._id)] = doc.value;
    }
    return result;
  }

  async clear(): Promise<void> {
    await this.collection.deleteMany({});
  }
}

export class MongoAdapter extends BaseAdapter {
  readonly driver = 'mongodb';
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private readonly config: MongoConfig;

  constructor(config: MongoConfig) {
    super();
    this.config = config;
  }

  async connect(): Promise<void> {
    if (this.connected && this.client && this.db) return;

    const mongoModuleName = 'mongodb';
    let mongoMod: any;
    try {
      mongoMod = await import(mongoModuleName);
    } catch (err) {
      throw new Error(
        `MongoDB driver "mongodb" is not installed. Run "npm install mongodb" (or "bun add mongodb"): ${err}`,
      );
    }
    const MongoClientCtor = mongoMod.MongoClient ?? mongoMod.default?.MongoClient;

    this.client = new MongoClientCtor(this.config.uri, this.config.options);
    await this.client!.connect();
    this.db = this.client!.db(this.config.dbName);
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.connected || !this.client) return;
    await this.client.close();
    this.client = null;
    this.db = null;
    this.connected = false;
  }

  private assertConnected(): Db {
    if (!this.connected || !this.db) {
      throw new Error('MongoAdapter is not connected. Call connect() first.');
    }
    return this.db;
  }

  getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType> {
    const db = this.assertConnected();
    return new MongoRepository<T, IdType>(db, collectionName);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    const db = this.assertConnected();
    return new MongoKeyValueStore<V>(db, namespace);
  }

  getRawClient<Client = Db>(): Client {
    return this.assertConnected() as unknown as Client;
  }
}
