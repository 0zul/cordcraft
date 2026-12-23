import type { Guild, Message } from 'discord.js';

export interface GuildMessageSearchOptions {
  /** Text query to search for in message content */
  content?: string;
  /** Filter by one or more author user IDs */
  authorIds?: string[];
  /** Filter by one or more channel IDs */
  channelIds?: string[];
  /** Filter by mentioned user IDs */
  mentionIds?: string[];
  /** Filter by message attachments/embeds/links (`'link' | 'embed' | 'file' | 'video' | 'image' | 'sound' | 'sticker' | 'poll'`) */
  has?: string[];
  /** Minimum snowflake ID (after timestamp) */
  minId?: string;
  /** Maximum snowflake ID (before timestamp) */
  maxId?: string;
  /** Whether to include NSFW channels */
  includeNsfw?: boolean;
  /** Maximum results to return (default 25) */
  limit?: number;
  /** Pagination offset */
  offset?: number;
  /** Sort field (`'timestamp' | 'relevance'`) */
  sortBy?: 'timestamp' | 'relevance';
  /** Sort direction (`'asc' | 'desc'`) */
  sortOrder?: 'asc' | 'desc';
}

export interface GuildMessageSearchResult {
  totalResults: number;
  messages: Message[];
  raw: any;
}

/**
 * Clean, typed wrapper around `discord.js@14.29.0`'s `Guild#searchMessages()` for
 * moderation logs, message audits, and content search.
 */
export async function searchGuildMessages(
  guild: Pick<Guild, 'searchMessages'>,
  options: GuildMessageSearchOptions = {},
): Promise<GuildMessageSearchResult> {
  const query: Record<string, any> = {};

  if (options.content !== undefined) query.content = options.content;
  if (options.authorIds?.length) query.authors = options.authorIds;
  if (options.channelIds?.length) query.channels = options.channelIds;
  if (options.mentionIds?.length) query.mentions = options.mentionIds;
  if (options.has?.length) query.has = options.has;
  if (options.minId !== undefined) query.minId = options.minId;
  if (options.maxId !== undefined) query.maxId = options.maxId;
  if (options.includeNsfw !== undefined) query.includeNsfw = options.includeNsfw;
  if (options.limit !== undefined) query.limit = options.limit;
  if (options.offset !== undefined) query.offset = options.offset;
  if (options.sortBy !== undefined) query.sortBy = options.sortBy;
  if (options.sortOrder !== undefined) query.sortOrder = options.sortOrder;

  const raw: any = await (guild as any).searchMessages(query);

  let messages: Message[] = [];
  if (raw?.messages) {
    if (Array.isArray(raw.messages)) {
      messages = raw.messages;
    } else if (typeof raw.messages.values === 'function') {
      messages = Array.from(raw.messages.values());
    }
  }

  const totalResults =
    typeof raw?.totalResults === 'number'
      ? raw.totalResults
      : typeof raw?.total_results === 'number'
        ? raw.total_results
        : messages.length;

  return {
    totalResults,
    messages,
    raw,
  };
}
