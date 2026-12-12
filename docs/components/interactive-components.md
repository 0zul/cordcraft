# 🧩 Interactive Components & Paginator

CordCraft handles Discord buttons, select menus, and modals with parameterized route pattern matching (`{param}`) and RegEx matching.

---

## 1. Buttons (`defineButton`)

```typescript
import { defineButton } from 'cordcraft';

// 1. Static customId
export const HelpButton = defineButton('help:open', async (ctx) => {
  await ctx.reply('Here is the help guide...');
});

// 2. Parameterized pattern matching
// Matches "role:claim:123456789" ➔ ctx.params.roleId = "123456789"
export const ClaimRoleButton = defineButton('role:claim:{roleId}', async (ctx) => {
  const roleId = ctx.params.roleId;
  await ctx.member?.roles.add(roleId);
  await ctx.replySuccess('Role Assigned', `Granted role <@&${roleId}>!`, true);
});
```

---

## 2. Select Menus (`defineSelectMenu`)

Works with String Selects, User Selects, Role Selects, and Channel Selects:

```typescript
import { defineSelectMenu } from 'cordcraft';

export const CategorySelect = defineSelectMenu('shop:select:{userId}', async (ctx) => {
  const targetUserId = ctx.params.userId;
  const selectedCategory = ctx.values[0]; // array of selected values

  await ctx.reply(`Selected category: ${selectedCategory}`);
});
```

---

## 3. Modals (`defineModal`)

```typescript
import { defineModal } from 'cordcraft';

export const FeedbackModal = defineModal('modal:feedback:{ticketId}', async (ctx) => {
  const ticketId = ctx.params.ticketId;
  const feedbackText = ctx.getText('feedback_input');

  await ctx.replySuccess('Feedback Submitted', `Thank you for your feedback on ticket #${ticketId}!`, true);
});
```

---

## 4. Built-in Multi-Page Embed Paginator

Create responsive, interactive multi-page embeds in a single line of code:

```typescript
const pages = [
  new CustomEmbed().setTitle('Leaderboard - Page 1').setDescription('1. Alice - 10,000\n2. Bob - 8,500'),
  new CustomEmbed().setTitle('Leaderboard - Page 2').setDescription('3. Charlie - 7,200\n4. Dave - 5,000'),
  new CustomEmbed().setTitle('Leaderboard - Page 3').setDescription('5. Eve - 3,400\n6. Frank - 1,200'),
];

// Spawns ⏮️ ◀️ ▶️ ⏭️ buttons and manages state automatically
await ctx.paginate(pages, {
  timeoutMs: 60_000, // disables buttons after 60s
  ephemeral: false,
});
```

---

## 5. One-Line Confirmation & Modal Prompts (`ctx.confirm` & `ctx.askModal`)

Prompt the user for confirmation or modal input directly inside a command without registering separate handlers:

```typescript
import { ButtonStyle, TextInputStyle } from 'discord.js';

// 1. Confirmation dialog -> resolves to boolean
const confirmed = await ctx.confirm({
  title: 'Reset Leaderboard?',
  description: 'This will clear all seasonal XP.',
  confirmLabel: 'Yes, Reset',
  confirmStyle: ButtonStyle.Danger,
  confirmMessage: 'Leaderboard reset!',
  cancelMessage: 'Cancelled.',
});

if (!confirmed) return;

// 2. Inline modal prompt -> resolves to ModalContext | null (on timeout)
const modal = await ctx.askModal({
  title: 'Ban Reason',
  fields: [
    {
      customId: 'reason',
      label: 'Why are you banning this member?',
      style: TextInputStyle.Paragraph,
      required: true,
    },
  ],
});

if (!modal) return;
await modal.replySuccess('Banned', `Reason: ${modal.getText('reason')}`);
```
