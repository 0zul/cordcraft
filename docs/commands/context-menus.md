# 🎯 Context Menu Commands

Context menus allow users to right-click a Discord user or message and run actions through the **Apps** sub-menu.

---

## 1. User Context Menu (`defineUserCommand`)

Triggered by right-clicking on any member or user in a Discord server or DM.

```typescript
import { defineUserCommand, CustomEmbed } from 'cordcraft';

export const UserProfileCommand = defineUserCommand({
  name: 'View Profile',
  category: 'General',
  cooldown: 5,
  run: async (ctx) => {
    // Automatically populated target user and member
    const user = ctx.targetUser;
    const member = ctx.targetMember;

    const embed = new CustomEmbed()
      .setTitle(`${user.username}'s Profile`)
      .setThumbnail(user.displayAvatarURL())
      .addFields(
        { name: 'User ID', value: user.id, inline: true },
        { name: 'Account Created', value: user.createdAt.toLocaleDateString(), inline: true },
        { name: 'Joined Server', value: member?.joinedAt?.toLocaleDateString() ?? 'N/A', inline: true },
      );

    await ctx.reply({ embeds: [embed] });
  },
});
```

---

## 2. Message Context Menu (`defineMessageCommand`)

Triggered by right-clicking on any Discord message.

```typescript
import { defineMessageCommand } from 'cordcraft';

export const BookmarkCommand = defineMessageCommand({
  name: 'Bookmark Message',
  run: async (ctx) => {
    // Automatically populated target message
    const msg = ctx.targetMessage;

    // Save to user bookmarks in database
    const bookmarks = ctx.getRepository('bookmarks');
    await bookmarks.create({
      userId: ctx.user.id,
      messageId: msg.id,
      content: msg.content,
      authorTag: msg.author.tag,
    });

    await ctx.replySuccess(
      'Message Saved',
      `Saved message from **${msg.author.tag}** to your bookmarks!`,
      true, // ephemeral
    );
  },
});
```
