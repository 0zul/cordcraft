# 🛡️ Command Deployment & REST Diffing

Managing Discord slash commands via Discord's REST API can easily exhaust rate limits if redeployed needlessly on every bot restart.

CordCraft implements a **two-layer duplicate prevention and smart diffing architecture**:

---

## 1. Local Duplicate Registration Policy

If your code or loaded modules attempt to register a command with an identical name:

```typescript
const client = new BotClient({
  // 'warn' (default) | 'ignore' | 'replace' | 'throw'
  duplicateCommandPolicy: 'warn',
});
```

| Policy | Behavior |
| :--- | :--- |
| `'warn'` | Logs a warning and keeps the existing registration, skipping the duplicate. |
| `'ignore'` | Silently ignores the duplicate registration, keeping the original. |
| `'replace'` | Silently overwrites the existing command with the new definition. |
| `'throw'` | Throws an error, preventing the bot from starting. |

---

## 2. Smart Discord REST Diffing (Zero Redundant Deploys)

When `client.deployCommands()` or `autoDeployCommands: true` runs:
1. CordCraft queries Discord for already registered commands via REST.
2. It differentiates commands by `${type}:${name}` so Slash Commands, User Context Menus, and Message Context Menus never conflict even if they share the exact same name.
3. It performs a deep comparison of names, descriptions, options, option types, choices, nested subcommands, and permissions.
4. **If no changes exist, it skips the deployment call entirely**:
   ```
   [INFO] [Commands] All 18 commands are already in sync with Discord (global). Skipping deployment.
   ```
5. If changes are detected, it updates Discord and logs the exact diff:
   ```
   [INFO] [Commands] Syncing 18 commands to Discord (global) [2 new, 1 updated, 0 removed]...
   ```

### Force Deployment
To force a sync regardless of diffing:
```typescript
await client.deployCommands(undefined, { force: true });
```
