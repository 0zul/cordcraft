import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'CordCraft',
  description:
    'An extensive, developer-friendly, fully-typed Discord Bot Framework for TypeScript with multi-database support, audio engine, hot-reloading, and guards.',
  base: '/cordcraft/',
  cleanUrls: true,
  lastUpdated: true,
  ignoreDeadLinks: 'localhostLinks',

  themeConfig: {
    search: {
      provider: 'local',
    },

    nav: [
      { text: 'Guide', link: '/getting-started' },
      { text: 'Commands', link: '/commands/slash-commands' },
      { text: 'Database', link: '/database/overview' },
      { text: 'CLI', link: '/cli/cli' },
      {
        text: 'Links',
        items: [
          { text: 'npm Package', link: 'https://www.npmjs.com/package/cordcraft' },
          { text: 'GitHub Releases', link: 'https://github.com/0zul/cordcraft/releases' },
          { text: 'Report an Issue', link: 'https://github.com/0zul/cordcraft/issues' },
        ],
      },
    ],

    sidebar: [
      {
        text: 'Getting Started',
        items: [
          { text: 'Introduction & Setup', link: '/getting-started' },
          { text: 'Documentation Index', link: '/README' },
          { text: 'Interactive CLI', link: '/cli/cli' },
        ],
      },
      {
        text: 'Core Architecture',
        items: [
          { text: 'BotClient', link: '/core/bot-client' },
          { text: 'Interaction Contexts', link: '/core/context' },
          { text: 'PresenceManager', link: '/core/presence' },
          { text: 'Global Error Boundary', link: '/core/error-boundary' },
          { text: 'Logger & Observability', link: '/core/logger' },
        ],
      },
      {
        text: 'Commands & Routing',
        items: [
          { text: 'Slash Commands', link: '/commands/slash-commands' },
          { text: 'Prefix Commands', link: '/commands/prefix-commands' },
          { text: 'Subcommands & Builder', link: '/commands/subcommands' },
          { text: 'Context Menu Commands', link: '/commands/context-menus' },
          { text: 'Deployment & Guild Scoping', link: '/commands/deployment' },
        ],
      },
      {
        text: 'Multi-Database Layer',
        items: [
          { text: 'Database Overview', link: '/database/overview' },
          { text: 'Multi-DB Allocation & Routing', link: '/database/multi-database-routing' },
          { text: 'Type-Safe Repositories', link: '/database/repository' },
          { text: 'Key-Value Store', link: '/database/key-value-store' },
          { text: 'Database Migrations', link: '/database/migrations' },
        ],
      },
      {
        text: 'Guards, Loader & Components',
        items: [
          { text: 'Guards & Middleware', link: '/guards-and-middleware/guards' },
          { text: 'Module Loader & Hot-Reload', link: '/loader/module-loader' },
          { text: 'Interactive Components', link: '/components/interactive-components' },
          { text: 'Components V2 & SmartContainer', link: '/ui/components-v2' },
          { text: 'Fluent UI & Inline Components', link: '/ui/fluent-ui-and-inline-components' },
          { text: 'Custom Framework Emojis', link: '/ui/custom-emojis' },
        ],
      },
      {
        text: 'Subsystems & Scale',
        items: [
          { text: 'Music Engine & Nodes', link: '/music/music-engine' },
          { text: 'Caching & Redis Layer', link: '/cache/caching-and-redis' },
          { text: 'Task & Cron Scheduler', link: '/tasks/task-scheduler' },
          { text: 'Internationalization (i18n)', link: '/i18n/internationalization' },
          { text: 'Event Diffing & Audit Logs', link: '/events/high-level-events-and-audit-logs' },
          { text: 'Mass-Action Queue', link: '/queue/mass-action-queue' },
          { text: 'Sharding & Cross-Process IPC', link: '/sharding/sharding-and-ipc' },
          { text: 'Webhooks Ingestion', link: '/webhooks/webhooks' },
          { text: 'Health Checks & HTTP Probes', link: '/health/health-checks' },
          { text: 'Prometheus Metrics', link: '/metrics/prometheus-metrics' },
          { text: 'Testing Harness', link: '/testing/testing-harness' },
        ],
      },
    ],

    socialLinks: [{ icon: 'github', link: 'https://github.com/0zul/cordcraft' }],

    editLink: {
      pattern: 'https://github.com/0zul/cordcraft/edit/main/docs/:path',
      text: 'Edit this page on GitHub',
    },

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © CordCraft',
    },
  },
});
