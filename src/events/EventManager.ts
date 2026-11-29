import type { ClientEvents } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type { EventDefinition } from './types.js';

export class EventManager {
  private events: EventDefinition<any>[] = [];

  constructor(private readonly client: BotClient) {}

  register<K extends keyof ClientEvents>(event: EventDefinition<K>): this {
    this.events.push(event);

    const listener = async (...args: ClientEvents[K]) => {
      try {
        await event.run(this.client, ...args);
      } catch (error) {
        this.client.logger.error(`Error in event listener "${String(event.name)}":`, error);
      }
    };

    if (event.once) {
      this.client.once(event.name, listener as any);
    } else {
      this.client.on(event.name, listener as any);
    }

    return this;
  }

  registerMany(events: EventDefinition<any>[]): this {
    for (const evt of events) {
      this.register(evt);
    }
    return this;
  }

  getAll(): EventDefinition<any>[] {
    return [...this.events];
  }
}
