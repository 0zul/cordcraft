import type { BotClient } from '../core/BotClient.js';

export const VOICE_STATUS_MAX_LENGTH = 500;

/**
 * Set a Discord Voice Channel's status message.
 * Uses `discord.js@14.29.0`'s native `VoiceChannel#setStatus()` when the channel is cached,
 * falling back to `PUT /channels/{channelId}/voice-status` when uncached.
 * Pass an empty string `""` or `null` to clear the voice channel status.
 */
export async function setVoiceChannelStatus(
  client: Pick<BotClient, 'rest' | 'logger'> & { channels?: BotClient['channels'] },
  channelId: string,
  status: string | null,
): Promise<void> {
  const normalized = (status ?? '').trim();
  if (normalized.length > VOICE_STATUS_MAX_LENGTH) {
    client.logger?.warn(
      `[VoiceStatus] Status for channel ${channelId} exceeds ${VOICE_STATUS_MAX_LENGTH} characters (${normalized.length}); truncating.`,
    );
  }
  const bodyStatus = normalized.slice(0, VOICE_STATUS_MAX_LENGTH);

  const cached = client.channels?.cache?.get?.(channelId) as any;
  if (cached && typeof cached.setStatus === 'function') {
    await cached.setStatus(bodyStatus);
    return;
  }

  await client.rest.put(`/channels/${channelId}/voice-status`, {
    body: { status: bodyStatus },
  });
}

/**
 * Clear a Discord Voice Channel's status message.
 */
export async function clearVoiceChannelStatus(
  client: Pick<BotClient, 'rest' | 'logger'> & { channels?: BotClient['channels'] },
  channelId: string,
): Promise<void> {
  await setVoiceChannelStatus(client, channelId, '');
}
