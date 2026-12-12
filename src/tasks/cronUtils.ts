/**
 * Parses a human duration string (e.g. '10s', '5m', '2h', '7d') into milliseconds.
 */
export function parseDuration(duration: string | number): number {
  if (typeof duration === 'number') return duration;

  const trimmed = duration.trim().toLowerCase();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)$/);
  if (!match) {
    const num = Number(trimmed);
    if (!isNaN(num)) return num;
    throw new Error(`Invalid duration string: "${duration}". Example formats: '30s', '15m', '2h', '1d'.`);
  }

  const value = parseFloat(match[1]!);
  const unit = match[2]!;

  switch (unit) {
    case 'ms':
    case 'millisecond':
    case 'milliseconds':
      return value;
    case 's':
    case 'sec':
    case 'second':
    case 'seconds':
      return value * 1000;
    case 'm':
    case 'min':
    case 'minute':
    case 'minutes':
      return value * 60 * 1000;
    case 'h':
    case 'hr':
    case 'hour':
    case 'hours':
      return value * 60 * 60 * 1000;
    case 'd':
    case 'day':
    case 'days':
      return value * 24 * 60 * 60 * 1000;
    case 'w':
    case 'week':
    case 'weeks':
      return value * 7 * 24 * 60 * 60 * 1000;
    default:
      throw new Error(`Unknown duration unit "${unit}" in "${duration}".`);
  }
}

/**
 * Checks if a specific value matches a single cron field pattern.
 * Supports: wildcard, step patterns like * / 15, exact values, comma-separated lists, and ranges (1-5).
 */
function matchCronField(pattern: string, value: number, min: number, max: number): boolean {
  if (pattern === '*') return true;

  // Step pattern: */15
  if (pattern.startsWith('*/')) {
    const step = parseInt(pattern.slice(2), 10);
    if (isNaN(step) || step <= 0) return false;
    return value % step === 0;
  }

  // Comma list: 1,5,10
  if (pattern.includes(',')) {
    const parts = pattern.split(',');
    return parts.some((p) => matchCronField(p.trim(), value, min, max));
  }

  // Range pattern: 1-5
  if (pattern.includes('-')) {
    const [startStr, endStr] = pattern.split('-');
    const start = parseInt(startStr!, 10);
    const end = parseInt(endStr!, 10);
    if (isNaN(start) || isNaN(end)) return false;
    return value >= start && value <= end;
  }

  // Exact number
  const exact = parseInt(pattern, 10);
  return value === exact;
}

/**
 * Checks if a given Date matches a 5-field cron pattern.
 * Pattern format: `<minute> <hour> <day-of-month> <month> <day-of-week>`
 */
export function matchesCron(pattern: string, date: Date): boolean {
  const fields = pattern.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Invalid cron pattern "${pattern}". Expected 5 fields: <min> <hour> <day> <month> <day-of-week>.`);
  }

  const [minP, hourP, domP, monthP, dowP] = fields;

  const minute = date.getMinutes();
  const hour = date.getHours();
  const dayOfMonth = date.getDate();
  const month = date.getMonth() + 1; // 1-12
  const dayOfWeek = date.getDay(); // 0-6 (0 = Sunday)

  if (!matchCronField(minP!, minute, 0, 59)) return false;
  if (!matchCronField(hourP!, hour, 0, 23)) return false;
  if (!matchCronField(domP!, dayOfMonth, 1, 31)) return false;
  if (!matchCronField(monthP!, month, 1, 12)) return false;
  if (!matchCronField(dowP!, dayOfWeek, 0, 6)) return false;

  return true;
}

/**
 * Finds the next upcoming execution Date for a 5-field cron pattern.
 */
export function getNextCronDate(pattern: string, fromDate = new Date()): Date {
  const next = new Date(fromDate.getTime());
  // Zero out seconds and ms
  next.setSeconds(0, 0);
  // Advance by 1 minute
  next.setMinutes(next.getMinutes() + 1);

  // Search ahead up to 5 years (approx 2,628,000 minutes)
  for (let i = 0; i < 2628000; i++) {
    if (matchesCron(pattern, next)) {
      return next;
    }
    next.setMinutes(next.getMinutes() + 1);
  }

  throw new Error(`Could not find next execution date for cron pattern: "${pattern}".`);
}
