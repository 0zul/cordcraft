import type { Guild, GuildAuditLogsEntry, AuditLogEvent } from 'discord.js';
import type { AuditLogMatcherOptions, AuditLogAction } from './highLevelTypes.js';

export class AuditLogMatcher {
  /**
   * Attempt to find the user / executor responsible for a specific guild action.
   * Tolerates asynchronous audit log creation delays by retrying if necessary.
   */
  async findExecutor(
    guild: Guild,
    action: AuditLogAction,
    targetId?: string,
    options: AuditLogMatcherOptions = {}
  ): Promise<GuildAuditLogsEntry | null> {
    const maxAgeMs = options.maxAgeMs ?? 7_000;
    const retries = options.retries ?? 2;
    const retryDelayMs = options.retryDelayMs ?? 400;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const logs = await guild.fetchAuditLogs({
          type: action as AuditLogEvent,
          limit: 6,
        });

        const now = Date.now();
        for (const entry of logs.entries.values()) {
          const age = now - entry.createdTimestamp;
          if (age > maxAgeMs) continue;

          // Check targetId match if provided
          if (targetId) {
            const entryTargetId = entry.targetId ?? (entry.target as any)?.id;
            if (entryTargetId === targetId) {
              return entry;
            }
          } else {
            return entry;
          }
        }
      } catch {
        // Missing permissions (50013) or other Discord REST error
        break;
      }

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }

    return null;
  }
}
