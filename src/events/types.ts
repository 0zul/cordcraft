import type { ClientEvents } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';

export interface EventDefinition<K extends keyof ClientEvents = keyof ClientEvents> {
  name: K;
  once?: boolean;
  run: (client: BotClient, ...args: ClientEvents[K]) => Promise<void> | void;
}

/**
 * Easily define a strongly-typed Discord event listener.
 *
 * @example
 * ```ts
 * export const ReadyEvent = defineEvent('ready', (client) => {
 *   client.logger.info(`Logged in as ${client.user?.tag}!`);
 * });
 * ```
 */
export function defineEvent<K extends keyof ClientEvents>(
  name: K,
  run: (client: BotClient, ...args: ClientEvents[K]) => Promise<void> | void,
  options?: { once?: boolean },
): EventDefinition<K> {
  return {
    name,
    once: options?.once ?? false,
    run,
  };
}
