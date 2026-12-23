import { EventEmitter } from 'node:events';
import type { GuildMember, VoiceBasedChannel, VoiceState } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type { HighLevelEvents } from './highLevelTypes.js';

export class EventDiffEngine extends EventEmitter {
  private attached = false;
  private voiceStatusCache = new Map<string, string | null>();

  constructor(private readonly client?: BotClient) {
    super();
  }

  attach(client?: BotClient): this {
    const targetClient = client ?? this.client;
    if (!targetClient || this.attached) return this;

    targetClient.on('guildMemberUpdate', (oldMember, newMember) => {
      this.diffGuildMember(oldMember as GuildMember, newMember as GuildMember);
    });

    targetClient.on('voiceStateUpdate', (oldState, newState) => {
      this.diffVoiceState(oldState as VoiceState, newState as VoiceState);
    });

    (targetClient as any).on('voiceChannelStatusUpdate', (channel: VoiceBasedChannel, status: string | null) => {
      this.diffVoiceChannelStatus(channel, status);
    });

    this.attached = true;
    return this;
  }

  diffVoiceChannelStatus(channel: VoiceBasedChannel, newStatus: string | null): void {
    if (!channel) return;
    const normalizedNew = newStatus && newStatus.length > 0 ? newStatus : null;
    const oldStatus = this.voiceStatusCache.has(channel.id)
      ? (this.voiceStatusCache.get(channel.id) ?? null)
      : null;

    if (oldStatus !== normalizedNew) {
      this.voiceStatusCache.set(channel.id, normalizedNew);
      this.emit('voiceChannelStatusUpdate', channel, oldStatus, normalizedNew);
    }
  }

  diffGuildMember(oldMember: GuildMember, newMember: GuildMember): void {
    if (!oldMember || !newMember) return;

    // 1. Role Add / Remove
    if (oldMember.roles && newMember.roles) {
      const oldRoleMap = oldMember.roles.cache;
      const newRoleMap = newMember.roles.cache;

      for (const [id, role] of newRoleMap.entries()) {
        if (!oldRoleMap.has(id)) {
          this.emit('memberRoleAdd', newMember, role);
        }
      }

      for (const [id, role] of oldRoleMap.entries()) {
        if (!newRoleMap.has(id)) {
          this.emit('memberRoleRemove', newMember, role);
        }
      }
    }

    // 2. Nickname Change
    if (oldMember.nickname !== newMember.nickname) {
      this.emit('memberNicknameChange', newMember, oldMember.nickname, newMember.nickname);
    }

    // 3. Nitro Boost / Unboost
    const oldBoost = Boolean(oldMember.premiumSince);
    const newBoost = Boolean(newMember.premiumSince);
    if (!oldBoost && newBoost) {
      this.emit('memberBoost', newMember);
    } else if (oldBoost && !newBoost) {
      this.emit('memberUnboost', newMember);
    }
  }

  diffVoiceState(oldState: VoiceState, newState: VoiceState): void {
    if (!oldState || !newState || !newState.member) return;
    const member = newState.member;

    // 1. Channel Join / Leave / Switch
    const oldChannel = oldState.channel;
    const newChannel = newState.channel;

    if (!oldChannel && newChannel) {
      this.emit('voiceChannelJoin', member, newChannel);
    } else if (oldChannel && !newChannel) {
      this.emit('voiceChannelLeave', member, oldChannel);
    } else if (oldChannel && newChannel && oldChannel.id !== newChannel.id) {
      this.emit('voiceChannelSwitch', member, oldChannel, newChannel);
    }

    // 2. Mute / Unmute
    if (oldState.selfMute !== newState.selfMute) {
      this.emit(newState.selfMute ? 'voiceMute' : 'voiceUnmute', member, 'self');
    }
    if (oldState.serverMute !== newState.serverMute) {
      this.emit(newState.serverMute ? 'voiceMute' : 'voiceUnmute', member, 'server');
    }

    // 3. Deaf / Undeaf
    if (oldState.selfDeaf !== newState.selfDeaf) {
      this.emit(newState.selfDeaf ? 'voiceDeaf' : 'voiceUndeaf', member, 'self');
    }
    if (oldState.serverDeaf !== newState.serverDeaf) {
      this.emit(newState.serverDeaf ? 'voiceDeaf' : 'voiceUndeaf', member, 'server');
    }
  }

  override on<K extends keyof HighLevelEvents>(
    event: K,
    listener: (...args: HighLevelEvents[K]) => void
  ): this {
    return super.on(event, listener as (...args: any[]) => void);
  }

  override once<K extends keyof HighLevelEvents>(
    event: K,
    listener: (...args: HighLevelEvents[K]) => void
  ): this {
    return super.once(event, listener as (...args: any[]) => void);
  }
}
