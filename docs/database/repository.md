# 📝 Type-Safe Repositories

Repositories provide standard CRUD operations with strict TypeScript typing and MongoDB-like filter operators across all database engines.

---

## 🛠️ Defining Models & Accessing Repositories

```typescript
import type { Identifiable } from 'cordcraft';

interface UserEconomy extends Identifiable {
  id: string; // User ID
  username: string;
  coins: number;
  level: number;
  tags?: string[];
}

// In any command handler or event listener:
const users = ctx.getRepository<UserEconomy>('user_economy');
```

---

## 🔍 CRUD Operations

### 1. `create` & `createMany`
```typescript
const newUser = await users.create({
  id: '123456789',
  username: 'Alex',
  coins: 500,
  level: 1,
});

await users.createMany([userA, userB, userC]);
```

### 2. `findById` & `findOne`
```typescript
const user = await users.findById('123456789');

const richUser = await users.findOne({ coins: { $gte: 1000 } });
```

### 3. `find` (Filtering, Sorting & Pagination)
```typescript
const top10 = await users.find(
  {
    level: { $gte: 5 },
    coins: { $gt: 100 },
  },
  {
    sort: { coins: 'desc' },
    limit: 10,
    skip: 0,
  },
);
```

### 4. `updateById` & `update`
```typescript
// Update by ID
await users.updateById('123456789', { coins: 750 });

// Bulk update with filter
const updatedRows = await users.update(
  { level: 1 },
  { level: 2 },
);
```

### 5. `upsert` (Insert or Update)
```typescript
// If id exists -> updates. If not -> inserts.
await users.upsert('123456789', {
  id: '123456789',
  coins: 100,
});
```

### 6. `deleteById` & `delete`
```typescript
await users.deleteById('123456789');

await users.delete({ coins: { $lte: 0 } });
```

### 7. `count`
```typescript
const total = await users.count({ level: { $gte: 10 } });
```

---

## 📊 Filter Operators

| Operator | Meaning | Example |
| :--- | :--- | :--- |
| `$eq` | Equals | `{ status: { $eq: 'active' } }` |
| `$ne` | Not equals | `{ status: { $ne: 'banned' } }` |
| `$gt` | Greater than | `{ coins: { $gt: 100 } }` |
| `$gte` | Greater than or equal | `{ level: { $gte: 5 } }` |
| `$lt` | Less than | `{ strikes: { $lt: 3 } }` |
| `$lte` | Less than or equal | `{ balance: { $lte: 0 } }` |
| `$in` | In array | `{ role: { $in: ['admin', 'moderator'] } }` |
| `$nin` | Not in array | `{ id: { $nin: ['blacklisted_id'] } }` |
| `$like` | Substring match (SQL LIKE) | `{ username: { $like: '%bot%' } }` |
