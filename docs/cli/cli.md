# 🖥️ Interactive CordCraft CLI

CordCraft ships an interactive CLI (`npx cordcraft` or `bunx cordcraft`) powered by `@clack/prompts` to scaffold projects, generate typed modules, diagnose your setup, and deploy slash commands from your terminal.

---

## 🚀 Quick Launch

Run with no arguments to open the interactive main menu:

```bash
npx cordcraft
# or with bun:
bunx cordcraft
```

---

## 1. `cordcraft init [name]` — Interactive Project Scaffolder

Walks you through creating a ready-to-run TypeScript bot:
- **Runtime / Package Manager**: Bun, pnpm, or npm
- **Database**: SQLite, PostgreSQL, MySQL, MongoDB, or **Multi-Database (PostgreSQL + MongoDB with routing)**
- **Optional Modules**: Redis caching, i18n, Health & Prometheus metrics, External Webhooks, Music engine, Unit testing (`cordcraft/testing`)
- **Template Preset**: `Minimal`, `Standard`, or `Full-Featured`

```bash
# Interactive wizard
npx cordcraft init luma-bot

# Non-interactive with flags
npx cordcraft init luma-bot --pm bun --db multi --template full --redis --i18n --health --webhooks --testing --yes
```

---

## 2. `cordcraft generate` (alias `cordcraft g`) — Module Generator

Quickly scaffold typed files inside an existing CordCraft project:

```bash
# Interactive generator wizard
npx cordcraft g

# One-liners
npx cordcraft g command ban --variant slash --yes
npx cordcraft g command config --variant subcommands --yes
npx cordcraft g command profile --variant user --yes
npx cordcraft g event role-log --variant highlevel --yes
npx cordcraft g guard is-moderator --yes
npx cordcraft g component ticket-modal --variant modal --yes
npx cordcraft g task daily-cleanup --variant cron --yes
```

---

## 3. `cordcraft doctor` — Project & Environment Diagnostics

Checks your project directory before running your bot:
- Node.js (`>= 18`) or Bun runtime version
- `package.json`, `discord.js`, and `tsconfig.json`
- `.env` and `DISCORD_TOKEN` configuration
- Optional database driver packages (`pg`, `mysql2`, `mongodb`, `better-sqlite3`, `ioredis`) matching your configured DB/Redis env vars
- `src/commands` directory presence

```bash
npx cordcraft doctor
```

---

## 4. `cordcraft deploy` — Standalone Slash Command Sync

Sync or clear Discord slash commands without booting the full bot:

```bash
# Sync globally (uses smart REST diffing — skips if unchanged)
npx cordcraft deploy

# Sync to a test guild instantly
npx cordcraft deploy --guild 123456789012345678

# Force REST push
npx cordcraft deploy --force

# Clear all deployed commands for a guild
npx cordcraft deploy --guild 123456789012345678 --clear
```
