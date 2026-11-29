# 📂 File-System Module Loader & Hot-Reloading

`ModuleLoader` eliminates manual imports by scanning your project directories, automatically identifying commands, events, and components, and registering them into CordCraft.

---

## 🚀 Basic Usage

Call `client.loadModules` during bot startup:

```typescript
await client.loadModules({
  commandsDir: './src/commands',       // Recursively loads slash & context menu commands
  eventsDir: './src/events',           // Recursively loads event listeners
  componentsDir: './src/components',   // Recursively loads buttons, select menus, modals
  watch: process.env.NODE_ENV === 'development', // 🔄 Enables hot-reloading!
});
```

---

## 🗂️ Recommended Folder Structure

```
src/
├── commands/
│   ├── economy/
│   │   ├── balance.ts
│   │   └── pay.ts
│   ├── moderation/
│   │   ├── ban.ts
│   │   └── kick.ts
│   └── general/
│       └── ping.ts
├── events/
│   ├── ready.ts
│   └── guildMemberAdd.ts
└── components/
    ├── rolesButton.ts
    └── ticketModal.ts
```

---

## 🔄 Hot-Reloading in Development

When `watch: true` is enabled:
- CordCraft monitors module directories using debounced file watchers.
- When an existing file is edited and saved:
  1. The previous handlers originating from that file are unregistered.
  2. The module cache is invalidated (cache-busting query strings for ESM/Bun and `require.cache` for CJS).
  3. The updated definitions are dynamically re-imported and registered into memory **without restarting the bot process**.
- When a file is deleted from the filesystem, its registered commands or components are cleanly detached.

---

## ⚙️ Options

```typescript
export interface ModuleLoaderOptions {
  /** Directory containing slash and context menu commands */
  commandsDir?: string;
  /** Directory containing Discord event listeners */
  eventsDir?: string;
  /** Directory containing interactive components (buttons, select menus, modals) */
  componentsDir?: string;
  /** Valid file extensions to load (default: ['.ts', '.js', '.mjs', '.cjs']) */
  extensions?: string[];
  /** File patterns or names to ignore */
  ignore?: (string | RegExp)[];
  /** Whether to watch directories and hot-reload changes during development */
  watch?: boolean;
  /** Debounce delay in milliseconds for file events (default: 150) */
  watchDebounceMs?: number;
}
```
