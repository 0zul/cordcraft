import type { BotClient } from '../core/BotClient.js';

export const VOICE_STATUS_MAX_LENGTH = 500;

/**
 * Set a Discord Voice Channel's status message via `PUT /channels/{channelId}/voice-status`.
 * Pass an empty string `""` or `null` to clear the voice channel status.
 *
 * Note: Requires `ManageChannels` (or `SetVoiceChannelStatus`) permission in the target voice channel.
 */
export async function setVoiceChannelStatus(
  client: Pick<BotClient, 'rest' | 'logger'>,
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

  await client.rest.put(`/channels/${channelId}/voice-status`, {
    body: { status: bodyStatus },
  });
}

/**
 * Clear a Discord Voice Channel's status message.
 */
export async function clearVoiceChannelStatus(
  client: Pick<BotClient, 'rest' | 'logger'>,
  channelId: string,
): Promise<void> {
  await setVoiceChannelStatus(client, channelId, '');
}
