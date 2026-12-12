# 🎵 Audio & Voice Engine (Lavalink & NodeLink)

CordCraft includes built-in client support for **Lavalink** (v3 & v4) and **NodeLink** voice servers.

---

## ⚙️ Configuration

Configure voice nodes in `BotClient`:

```typescript
const client = new BotClient({
  music: {
    defaultSearchSource: 'youtube', // 'youtube' | 'soundcloud' | 'spotify'
    autoLeaveOnEmpty: true,
    nodes: [
      {
        name: 'primary-node',
        host: 'localhost',
        port: 2333,
        password: 'youshallnotpass',
        secure: false,
      },
    ],
  },
});
```

---

## 🎧 Managing Playback

Inside any command handler with `ctx`:

```typescript
// 1. Get or create a player for this guild
const player = client.music.createPlayer({
  guildId: ctx.guildId!,
  voiceChannelId: ctx.member!.voice.channelId!,
  textChannelId: ctx.channelId,
  selfDeaf: true,
});

// 2. Search for tracks
const searchResult = await client.music.search('Never Gonna Give You Up', {
  source: 'youtube',
});

if (searchResult.loadType === 'playlist' && searchResult.data) {
  const tracks = searchResult.data.tracks;
  player.queue.add(tracks);
  await ctx.replySuccess('Playlist Queued', `Added ${tracks.length} tracks.`);
} else if (searchResult.loadType === 'search' && searchResult.data.length > 0) {
  const track = searchResult.data[0]!;
  player.queue.add(track);
  await ctx.replySuccess('Track Queued', `Added **${track.info.title}** to the queue.`);
} else if (searchResult.loadType === 'track' && searchResult.data) {
  player.queue.add(searchResult.data);
  await ctx.replySuccess('Track Queued', `Added **${searchResult.data.info.title}** to the queue.`);
}

// 3. Start playback if not already playing
if (!player.playing && !player.paused) {
  await player.play();
}
```

---

## 🎛️ Playback Controls

```typescript
const player = ctx.player; // shortcut on CommandContext

// Pause & Resume
await player.pause(true);
await player.pause(false);

// Volume (0 - 1000)
await player.setVolume(75);

// Seeking
await player.seek(30_000); // jump to 30 seconds

// Loop Modes ('none' | 'track' | 'queue')
player.setLoop('track');

// Filters & Audio Effects
await player.setFilters({
  karaoke: { level: 1.0, monoLevel: 1.0 },
  timescale: { speed: 1.2, pitch: 1.1, rate: 1.0 }, // Nightcore
});
```

---

## 📜 Queue Controls

```typescript
// Track queue inspection
const queue = player.queue;
const current = queue.current;
const upcoming = queue.tracks;

// Shuffle & Clear
queue.shuffle();
queue.clear();
```
