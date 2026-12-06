# 🗄️ Multi-Database Layer Overview

CordCraft is the first Discord bot framework designed with a universal, unified database layer that lets you switch between **SQLite**, **PostgreSQL**, **MySQL**, and **MongoDB** without altering a single line of your bot's business logic.

---

## 🔌 Supported Database Drivers

### 1. SQLite (`sqlite`)
Perfect for local development, small to medium bots, or single-process hosting.
```typescript
const client = new BotClient({
  database: {
    driver: 'sqlite',
    filename: './bot.sqlite', // or ':memory:'
  },
});
```

### 2. PostgreSQL (`postgres`)
Recommended for scalable, multi-shard production bots.
```typescript
const client = new BotClient({
  database: {
    driver: 'postgres',
    connectionString: process.env.DATABASE_URL,
    maxConnections: 20,
  },
});
```

### 3. MySQL (`mysql`)
```typescript
const client = new BotClient({
  database: {
    driver: 'mysql',
    host: 'localhost',
    port: 3306,
    user: 'bot_user',
    password: 'password',
    database: 'discord_bot',
  },
});
```

### 4. MongoDB (`mongodb`)
```typescript
const client = new BotClient({
  database: {
    driver: 'mongodb',
    uri: 'mongodb://localhost:27017',
    dbName: 'discord_bot',
  },
});
```

---

## 🚀 Key Advantages

1. **Write Once, Run on Any DB**: Whether using SQL or Mongo document store, `repo.find({ coins: { $gte: 100 } })` works identically.
2. **Built-in Auto Table Creation**: In SQLite, Postgres, and MySQL, tables and JSON columns are automatically provisioned on first use.
3. **Native Escape Hatch**: Need custom SQL or native MongoDB aggregation? Call `repo.raw()` or `client.database.raw()` at any time to access the underlying driver client directly!
4. **Simultaneous Multi-Database Allocation**: Connect to multiple databases at once (e.g., PostgreSQL as your primary DB + MongoDB for logs/analytics) and route tables/KV stores declaratively. See [Multi-Database Allocation & Routing](./multi-database-routing.md).
