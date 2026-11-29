import type { Filter, FindOptions } from './types.js';

export function matchesFilter<T>(item: T, filter?: Filter<T>): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;

  for (const [key, condition] of Object.entries(filter)) {
    const itemVal = (item as any)[key];

    if (condition !== null && typeof condition === 'object' && !Array.isArray(condition)) {
      const op = condition as any;
      if ('$eq' in op && itemVal !== op.$eq) return false;
      if ('$ne' in op && itemVal === op.$ne) return false;
      if ('$gt' in op && !(itemVal > op.$gt)) return false;
      if ('$gte' in op && !(itemVal >= op.$gte)) return false;
      if ('$lt' in op && !(itemVal < op.$lt)) return false;
      if ('$lte' in op && !(itemVal <= op.$lte)) return false;
      if ('$in' in op && Array.isArray(op.$in) && !op.$in.includes(itemVal)) return false;
      if ('$nin' in op && Array.isArray(op.$nin) && op.$nin.includes(itemVal)) return false;
      if ('$like' in op && typeof op.$like === 'string') {
        const regexStr = op.$like.replace(/%/g, '.*').replace(/_/g, '.');
        const regex = new RegExp(`^${regexStr}$`, 'i');
        if (!regex.test(String(itemVal ?? ''))) return false;
      }
    } else {
      if (itemVal !== condition) return false;
    }
  }
  return true;
}

export function sortItems<T>(items: T[], sort?: FindOptions<T>['sort']): T[] {
  if (!sort || Object.keys(sort).length === 0) return items;
  const entries = Object.entries(sort) as [keyof T, 'asc' | 'desc' | 'ASC' | 'DESC'][];

  return [...items].sort((a, b) => {
    for (const [key, order] of entries) {
      const valA = a[key];
      const valB = b[key];
      const isAsc = String(order).toLowerCase() === 'asc';

      if (valA === valB) continue;
      if (valA === undefined || valA === null) return isAsc ? -1 : 1;
      if (valB === undefined || valB === null) return isAsc ? 1 : -1;

      if (valA < valB) return isAsc ? -1 : 1;
      if (valA > valB) return isAsc ? 1 : -1;
    }
    return 0;
  });
}
