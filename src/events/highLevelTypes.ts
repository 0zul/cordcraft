import type { GuildMember, Role, VoiceBasedChannel, GuildAuditLogsEntry, AuditLogEvent } from 'discord.js';

export interface HighLevelEvents {
  memberRoleAdd: [member: GuildMember, role: Role];
  memberRoleRemove: [member: GuildMember, role: Role];
  memberNicknameChange: [member: GuildMember, oldNickname: string | null, newNickname: string | null];
  memberBoost: [member: GuildMember];
  memberUnboost: [member: GuildMember];
  voiceChannelJoin: [member: GuildMember, channel: VoiceBasedChannel];
  voiceChannelLeave: [member: GuildMember, channel: VoiceBasedChannel];
  voiceChannelSwitch: [member: GuildMember, oldChannel: VoiceBasedChannel, newChannel: VoiceBasedChannel];
  voiceMute: [member: GuildMember, type: 'self' | 'server'];
  voiceUnmute: [member: GuildMember, type: 'self' | 'server'];
  voiceDeaf: [member: GuildMember, type: 'self' | 'server'];
  voiceUndeaf: [member: GuildMember, type: 'self' | 'server'];
  voiceChannelStatusUpdate: [
    channel: VoiceBasedChannel,
    oldStatus: string | null,
    newStatus: string | null,
  ];
}

export interface AuditLogMatcherOptions {
  maxAgeMs?: number;
  retries?: number;
  retryDelayMs?: number;
}

export type MatchedAuditLogEntry = GuildAuditLogsEntry;
export type AuditLogAction = AuditLogEvent | number;
