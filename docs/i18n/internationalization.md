# 🌐 Built-in Internationalization (i18n)

CordCraft provides an integrated, zero-overhead Internationalization manager (`I18nManager` / `client.i18n`) allowing your Discord bot to communicate with users and guilds in their preferred language.

---

## 🌟 Highlights

- **Automatic Discord Locale Detection**: Automatically detects user or guild locale (`interaction.locale` / `interaction.guildLocale`).
- **Context Helper (`ctx.t`)**: Directly accessible across all interaction contexts (`CommandContext`, `ButtonContext`, `SelectMenuContext`, `ModalContext`, `UserCommandContext`, `MessageCommandContext`).
- **Dot-Notation Key Lookup**: Access nested translation keys seamlessly (e.g. `'commands.ping.response'`).
- **Parameter Interpolation**: Supports `{param}` and Mustache-style `{{param}}` syntax.
- **Pluralization & Fallbacks**: Configurable default locale (e.g., `'en-US'`) fallback when a translation key is missing in the target language.
- **Flexible Loaders**: Load dictionaries from JSON/YAML files on disk or declare them inline programmatically.

---

## ⚙️ Configuration

Configure i18n in your `BotClient` options:

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';
import path from 'node:path';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  i18n: {
    defaultLocale: 'en-US',
    fallbackLocale: 'en-US',
    localesPath: path.join(__dirname, 'locales'), // loads all .json/.yaml in directory
  },
});
```

---

## 📂 Dictionary Files

Create translation files in your `locales/` directory:

### `locales/en-US.json`
```json
{
  "common": {
    "welcome": "Welcome, {{user}}!",
    "error": "An error occurred: {{message}}"
  },
  "commands": {
    "ping": {
      "response": "🏓 Pong! Latency is {{latency}}ms."
    },
    "balance": {
      "result": "You currently have {{coins}} coins in your wallet."
    }
  }
}
```

### `locales/es-ES.json`
```json
{
  "common": {
    "welcome": "¡Bienvenido, {{user}}!",
    "error": "Ocurrió un error: {{message}}"
  },
  "commands": {
    "ping": {
      "response": "🏓 ¡Pong! La latencia es de {{latency}}ms."
    },
    "balance": {
      "result": "Actualmente tienes {{coins}} monedas en tu billetera."
    }
  }
}
```

---

## 🚀 Using `ctx.t()` in Commands

All interaction contexts provide `ctx.t(key, params?, locale?)`:

```typescript
import { defineCommand } from 'cordcraft';

export const pingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency',
  run: async (ctx) => {
    // Automatically uses ctx.interaction.locale or ctx.interaction.guildLocale!
    const reply = ctx.t('commands.ping.response', {
      latency: ctx.client.ws.ping,
    });

    await ctx.reply(reply);
  },
});
```

---

## 🧩 Programmatic Translations & Dictionary Loading

You can also register translations dynamically in code:

```typescript
// Register inline translations
client.i18n.loadTranslations('fr', {
  common: {
    welcome: 'Bienvenue, {{user}} !',
  },
});

// Translate standalone strings anywhere in your application
const text = client.i18n.t('common.welcome', { user: 'Alice' }, 'fr');
console.log(text); // "Bienvenue, Alice !"
```

---

## 🛠️ Helper Methods

```typescript
// Check if a locale is registered
client.i18n.hasLocale('de');

// Get list of supported locales
const available = client.i18n.getSupportedLocales(); // ['en-US', 'es-ES', 'fr']

// Resolve preferred locale for an interaction
const locale = client.i18n.resolveLocale(interaction);
```
