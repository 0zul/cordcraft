# 🗂️ Subcommands, Groups & CommandBuilder

CordCraft eliminates complex `switch (subcommand)` statements by allowing developers to declare subcommands and subcommand groups directly in the command definition.

---

## 1. Declarative Subcommands in `defineCommand`

CordCraft compiles subcommands into Discord options automatically and dispatches execution directly to the matching subcommand handler:

```typescript
import { defineCommand, ApplicationCommandOptionType } from 'cordcraft';

export const ConfigCommand = defineCommand({
  name: 'config',
  description: 'Server configuration settings',
  subcommands: {
    // 1. /config view
    view: {
      description: 'View current server configuration',
      run: async (ctx) => {
        await ctx.reply('Current configuration: ...');
      },
    },
  },
  groups: {
    // 2. /config roles add | /config roles remove
    roles: {
      description: 'Manage autoroles',
      subcommands: {
        add: {
          description: 'Add an autorole',
          options: [
            {
              name: 'role',
              description: 'The role to assign automatically',
              type: ApplicationCommandOptionType.Role,
              required: true,
            },
          ],
          run: async (ctx) => {
            const role = ctx.getRole('role', true);
            await ctx.replySuccess('Role Added', `Autorole set to ${role}`);
          },
        },
      },
    },
  },
});
```

---

## 2. Fluent `CommandBuilder`

If you prefer a chainable builder interface:

```typescript
import { CommandBuilder } from 'cordcraft';

export const UtilityCommand = new CommandBuilder('tools', 'Utility tools')
  .setCategory('Utility')
  .setCooldown(3)
  .addSubcommand('calc', 'Calculate a math expression', (sub) =>
    sub
      .addStringOption('expr', 'Expression to evaluate', true)
      .setHandler(async (ctx) => {
        const expr = ctx.getString('expr', true);
        await ctx.reply(`Evaluating: ${expr}`);
      }),
  )
  .addSubcommandGroup('roles', 'Role utilities', (group) =>
    group.addSubcommand('list', 'List server roles', (sub) =>
      sub.setHandler(async (ctx) => {
        await ctx.reply('Roles: ...');
      }),
    ),
  )
  .build();
```

---

## 3. Subcommand Context Helpers

Inside any command handler, you can inspect active subcommands:
- `ctx.subcommand`: Active subcommand name (or `null`).
- `ctx.subcommandGroup`: Active subcommand group name (or `null`).
- `ctx.isSubcommand(name, group?)`: Boolean check.
