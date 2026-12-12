import type { ClientEvents } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type { EventDefinition } from './types.js';

export class EventManager {
  private events: EventDefinition<any>[] = [];
  private listeners: Map<EventDefinition<any>, (...args: any[]) => void> = new Map();

  constructor(private readonly client: BotClient) {}

  register<K extends keyof ClientEvents>(event: EventDefinition<K>): this {
    this.events.push(event);

    const listener = async (...args: ClientEvents[K]) => {
      try {
        await event.run(this.client, ...args);
      } catch (error) {
        this.client.logger.error(`Error in event listener "${String(event.name)}":`, error);
        await this.client.handleError(error, 'event', { name: String(event.name) });
      }
    };

    this.listeners.set(event, listener as any);

    if (event.once) {
      this.client.once(event.name, listener as any);
    } else {
      this.client.on(event.name, listener as any);
    }

    return this;
  }

  unregister(event: EventDefinition<any>): boolean {
    const listener = this.listeners.get(event);
    if (listener) {
      this.client.off(event.name, listener as any);
      this.listeners.delete(event);
      const index = this.events.indexOf(event);
      if (index !== -1) {
        this.events.splice(index, 1);
      }
      return true;
    }
    return false;
  }

  unregisterAll(): void {
    for (const [event, listener] of this.listeners.entries()) {
      this.client.off(event.name, listener as any);
    }
    this.events = [];
    this.listeners.clear();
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
