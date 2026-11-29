import {
  BotClient,
  defineCommand,
  defineButton,
  ApplicationCommandOptionType,
  CustomEmbed,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  GatewayIntentBits,
} from '../../src/index.js';

// 1. Initialize BotClient with Lavalink / NodeLink voice nodes
const client = new BotClient({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
  music: {
    nodes: [
      {
        name: 'Primary-Lavalink',
        host: process.env.LAVALINK_HOST ?? 'localhost',
        port: Number(process.env.LAVALINK_PORT ?? 2333),
        password: process.env.LAVALINK_PASSWORD ?? 'youshallnotpass',
        serverType: 'lavalink',
      },
      {
        name: 'NodeLink-Fallback',
        host: process.env.NODELINK_HOST ?? 'localhost',
        port: Number(process.env.NODELINK_PORT ?? 2334),
        password: process.env.NODELINK_PASSWORD ?? 'youshallnotpass',
        serverType: 'nodelink',
      },
    ],
    defaultSearchSource: 'youtube',
    defaultVolume: 80,
    autoLeaveOnEmpty: true,
  },
});

// 2. Define Music Commands
const playCommand = defineCommand({
  name: 'play',
  description: 'Play a song or playlist from YouTube, Spotify, SoundCloud, etc.',
  guildOnly: true,
  options: [
    {
      name: 'query',
      description: 'Song name or URL to play',
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  run: async (ctx) => {
    const member = ctx.member;
    const voiceChannel = member?.voice?.channel;

    if (!voiceChannel) {
      await ctx.replyError('Voice Required', 'You must join a voice channel first!');
      return;
    }

    await ctx.deferReply();
    const query = ctx.getString('query', true);

    // Search query on Lavalink / NodeLink
    const res = await ctx.music.search(query);

    if (res.loadType === 'empty' || res.loadType === 'error' || !res.data) {
      await ctx.replyError('Not Found', `No tracks found for: \`${query}\``);
      return;
    }

    // Get or create player for this guild
    const player = ctx.music.createPlayer({
      guildId: ctx.guildId!,
      voiceChannelId: voiceChannel.id,
      textChannelId: ctx.channelId,
    });

    if (res.loadType === 'playlist') {
      const playlist = res.data as { info: { name: string }; tracks: any[] };
      player.queue.add(playlist.tracks);
      await ctx.replySuccess(
        'Playlist Enqueued',
        `Added **${playlist.tracks.length} tracks** from **${playlist.info.name}** to the queue!`,
      );
    } else {
      const tracks = Array.isArray(res.data) ? res.data : [res.data];
      const track = tracks[0];
      if (!track) {
        await ctx.replyError('Error', 'Unable to load track.');
        return;
      }

      player.queue.add(track);

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`music:pause:${ctx.guildId}`)
          .setLabel('⏯️ Pause/Resume')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`music:skip:${ctx.guildId}`)
          .setLabel('⏭️ Skip')
          .setStyle(ButtonStyle.Primary),
      );

      const embed = CustomEmbed.success(
        'Enqueued Track',
        `🎶 **[${track.info.title}](${track.info.uri})**\nDuration: \`${Math.floor(track.info.length / 60000)}:${String(Math.floor((track.info.length % 60000) / 1000)).padStart(2, '0')}\` • Author: \`${track.info.author}\``,
      );

      await ctx.interaction.editReply({ embeds: [embed], components: [row] });
    }

    // If player isn't playing, start playing
    if (!player.playing) {
      await player.play();
    }
  },
});

const skipCommand = defineCommand({
  name: 'skip',
  description: 'Skip the current track',
  guildOnly: true,
  run: async (ctx) => {
    const player = ctx.player;
    if (!player || !player.playing) {
      await ctx.replyError('Nothing Playing', 'No track is currently playing.');
      return;
    }

    const currentTitle = player.queue.current?.info.title ?? 'track';
    await player.skip();
    await ctx.replySuccess('Skipped', `Skipped **${currentTitle}**!`);
  },
});

const pauseCommand = defineCommand({
  name: 'pause',
  description: 'Pause or resume the music player',
  guildOnly: true,
  run: async (ctx) => {
    const player = ctx.player;
    if (!player || !player.playing) {
      await ctx.replyError('Nothing Playing', 'No track is currently playing.');
      return;
    }

    await player.pause(!player.paused);
    await ctx.replySuccess(
      player.paused ? 'Paused' : 'Resumed',
      `Playback has been **${player.paused ? 'paused' : 'resumed'}**.`,
    );
  },
});

// 3. Interactive Music Controls
const pauseButton = defineButton('music:pause:{guildId}', async (ctx) => {
  const player = ctx.client.music.getPlayer(ctx.params.guildId);
  if (!player) {
    await ctx.replyError('No Player', 'No active player for this server.', true);
    return;
  }

  await player.pause(!player.paused);
  await ctx.replySuccess(
    player.paused ? 'Paused' : 'Resumed',
    `Music has been ${player.paused ? 'paused' : 'resumed'}!`,
    true,
  );
});

const skipButton = defineButton('music:skip:{guildId}', async (ctx) => {
  const player = ctx.client.music.getPlayer(ctx.params.guildId);
  if (!player) {
    await ctx.replyError('No Player', 'No active player for this server.', true);
    return;
  }

  await player.skip();
  await ctx.replySuccess('Skipped', 'Skipped to next track!', true);
});

// 4. Music Events
client.music.on('trackStart', (player, track) => {
  client.logger.info(`[Music] Guild ${player.guildId} started playing: ${track?.info.title}`);
});

client.music.on('queueEnd', (player) => {
  client.logger.info(`[Music] Guild ${player.guildId} queue has finished.`);
});

// Register commands and components
client.commands.registerMany([playCommand, skipCommand, pauseCommand]);
client.components.registerButton(pauseButton);
client.components.registerButton(skipButton);

console.log('Music Bot configuration ready with Lavalink & NodeLink voice support.');
