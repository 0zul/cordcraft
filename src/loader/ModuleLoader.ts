import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ApplicationCommandType } from 'discord.js';
import type { BotClient } from '../core/BotClient.js';
import type { AnyCommandDefinition } from '../commands/types.js';
import type { EventDefinition } from '../events/types.js';
import type { ButtonDefinition, ModalDefinition, SelectMenuDefinition } from '../components/types.js';
import type { LoadedModuleItem, LoadResult, ModuleLoaderOptions } from './types.js';

const DEFAULT_EXTENSIONS = ['.ts', '.js', '.mjs', '.cjs'];

export class ModuleLoader {
  private fileToItems: Map<string, LoadedModuleItem[]> = new Map();
  private watchers: fs.FSWatcher[] = [];
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(private readonly client: BotClient) {}

  /**
   * Load modules (commands, events, components) from configured directories.
   */
  async load(options: ModuleLoaderOptions): Promise<LoadResult> {
    const result: LoadResult = {
      commands: 0,
      events: 0,
      components: 0,
      files: 0,
      errors: [],
    };

    const directories = [
      { dir: options.commandsDir, type: 'command' as const },
      { dir: options.eventsDir, type: 'event' as const },
      { dir: options.componentsDir, type: 'component' as const },
    ];

    const watchedDirs: string[] = [];

    for (const { dir, type } of directories) {
      if (!dir) continue;
      const resolvedDir = path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
      if (!fs.existsSync(resolvedDir)) {
        this.client.logger.warn(`[ModuleLoader] Directory not found: ${resolvedDir}`);
        continue;
      }

      watchedDirs.push(resolvedDir);
      const files = this.scanDirectory(resolvedDir, options);

      for (const file of files) {
        try {
          const loaded = await this.loadFile(file, type);
          result.files++;
          for (const item of loaded) {
            if (item.type === 'command') result.commands++;
            else if (item.type === 'event') result.events++;
            else if (item.type === 'component') result.components++;
          }
        } catch (error: any) {
          result.errors.push({ file, error: error instanceof Error ? error : new Error(String(error)) });
          this.client.logger.error(`[ModuleLoader] Failed to load "${file}":`, error);
        }
      }
    }

    if (options.watch) {
      this.watchDirectories(watchedDirs, options);
    }

    this.client.logger.info(
      `[ModuleLoader] Loaded ${result.commands} commands, ${result.events} events, ${result.components} components across ${result.files} files.`,
    );

    return result;
  }

  /**
   * Recursively scan directory for eligible module files.
   */
  private scanDirectory(dir: string, options: ModuleLoaderOptions): string[] {
    const validExts = options.extensions ?? DEFAULT_EXTENSIONS;
    const fileList: string[] = [];

    const walk = (currentDir: string) => {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);

        if (entry.name.startsWith('.') || entry.name.startsWith('_')) {
          continue;
        }

        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (!validExts.includes(ext)) continue;

          // Skip typings and test files
          if (
            entry.name.endsWith('.d.ts') ||
            entry.name.endsWith('.test.ts') ||
            entry.name.endsWith('.test.js') ||
            entry.name.endsWith('.spec.ts') ||
            entry.name.endsWith('.spec.js')
          ) {
            continue;
          }

          // Check custom ignore patterns
          if (options.ignore) {
            const shouldIgnore = options.ignore.some((pattern) => {
              if (typeof pattern === 'string') return entry.name.includes(pattern);
              return pattern.test(entry.name);
            });
            if (shouldIgnore) continue;
          }

          fileList.push(fullPath);
        }
      }
    };

    walk(dir);
    return fileList;
  }

  /**
   * Load and register definitions from a single file.
   */
  async loadFile(
    filePath: string,
    expectedType?: 'command' | 'event' | 'component',
    isReload = false,
  ): Promise<LoadedModuleItem[]> {
    // If reloading, first unregister existing items from this file
    if (isReload) {
      this.unregisterFile(filePath);
    }

    // Bust module cache in ESM / Bun
    const fileUrl = pathToFileURL(filePath).href + (isReload ? `?reload=${Date.now()}` : '');

    // Bust module cache in CommonJS if require cache is available
    if (typeof require !== 'undefined' && require.cache) {
      delete require.cache[require.resolve(filePath)];
    }

    const mod = await import(fileUrl);
    const exports = Object.values(mod);

    const loadedItems: LoadedModuleItem[] = [];

    for (const exp of exports) {
      if (!exp) continue;
      const candidates = Array.isArray(exp) ? exp : [exp];

      for (const candidate of candidates) {
        const item = this.identifyAndRegister(candidate, expectedType);
        if (item) {
          loadedItems.push(item);
        }
      }
    }

    this.fileToItems.set(filePath, loadedItems);
    return loadedItems;
  }

  /**
   * Identify definition type (Command, Event, or Component) and register it.
   */
  private identifyAndRegister(
    candidate: any,
    hint?: 'command' | 'event' | 'component',
  ): LoadedModuleItem | null {
    if (typeof candidate !== 'object' || candidate === null) return null;

    // 1. Slash or Context Menu Command
    if (
      typeof candidate.name === 'string' &&
      (candidate.run || candidate.subcommands || candidate.groups || candidate.type !== undefined) &&
      (hint === 'command' || hint === undefined || !hint)
    ) {
      const cmd = candidate as AnyCommandDefinition;
      this.client.commands.register(cmd, { duplicatePolicy: 'replace' });
      return { type: 'command', definition: cmd };
    }

    // 2. Event Listener
    if (
      typeof candidate.name === 'string' &&
      typeof candidate.run === 'function' &&
      (hint === 'event' || hint === undefined || candidate.once !== undefined)
    ) {
      const evt = candidate as EventDefinition<any>;
      this.client.events.register(evt);
      return { type: 'event', definition: evt };
    }

    // 3. Interactive Component (Button, Select Menu, Modal)
    if (
      (candidate.customId !== undefined || candidate.pattern !== undefined) &&
      typeof candidate.run === 'function'
    ) {
      if (candidate.type === 'select' || candidate.minValues !== undefined) {
        this.client.components.registerSelectMenu(candidate as SelectMenuDefinition);
      } else if (candidate.type === 'modal' || candidate.fields !== undefined) {
        this.client.components.registerModal(candidate as ModalDefinition);
      } else {
        this.client.components.registerButton(candidate as ButtonDefinition);
      }
      return { type: 'component', definition: candidate };
    }

    return null;
  }

  /**
   * Unregister all definitions originating from a specific file.
   */
  unregisterFile(filePath: string): void {
    const items = this.fileToItems.get(filePath);
    if (!items || items.length === 0) return;

    for (const item of items) {
      if (item.type === 'command') {
        const type = item.definition.type ?? ApplicationCommandType.ChatInput;
        this.client.commands.unregister(item.definition.name, type);
      } else if (item.type === 'event') {
        this.client.events.unregister(item.definition);
      } else if (item.type === 'component') {
        this.client.components.unregister(item.definition);
      }
    }

    this.fileToItems.delete(filePath);
  }

  /**
   * Watch directories for changes and hot-reload updated files.
   */
  watchDirectories(dirs: string[], options: ModuleLoaderOptions): void {
    const debounceMs = options.watchDebounceMs ?? 150;

    for (const dir of dirs) {
      try {
        const watcher = fs.watch(dir, { recursive: true }, (_eventType, filename) => {
          if (!filename) return;

          const fullPath = path.join(dir, filename);
          const ext = path.extname(filename).toLowerCase();
          const validExts = options.extensions ?? DEFAULT_EXTENSIONS;

          if (!validExts.includes(ext)) return;
          if (filename.startsWith('.') || filename.startsWith('_')) return;
          if (filename.endsWith('.d.ts') || filename.endsWith('.test.ts') || filename.endsWith('.spec.ts')) return;

          // Clear existing debounce timer for this file
          const existingTimer = this.debounceTimers.get(fullPath);
          if (existingTimer) {
            clearTimeout(existingTimer);
          }

          const timer = setTimeout(async () => {
            this.debounceTimers.delete(fullPath);

            try {
              if (fs.existsSync(fullPath)) {
                const reloaded = await this.loadFile(fullPath, undefined, true);
                this.client.logger.info(
                  `[ModuleLoader] 🔄 Hot-reloaded "${filename}" (${reloaded.length} item(s) re-registered).`,
                );
              } else {
                this.unregisterFile(fullPath);
                this.client.logger.info(`[ModuleLoader] 🗑️ Unregistered deleted module "${filename}".`);
              }
            } catch (err) {
              this.client.logger.error(`[ModuleLoader] Failed to hot-reload "${filename}":`, err);
            }
          }, debounceMs);

          this.debounceTimers.set(fullPath, timer);
        });

        this.watchers.push(watcher);
      } catch (err) {
        this.client.logger.error(`[ModuleLoader] Could not watch directory "${dir}":`, err);
      }
    }
  }

  /**
   * Stop all active directory watchers and debounce timers.
   */
  stopWatching(): void {
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();

    for (const watcher of this.watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore watcher close errors
      }
    }
    this.watchers = [];
  }

  /**
   * Returns a snapshot of currently loaded files and item counts.
   */
  getLoadedSummary(): { files: number; totalItems: number } {
    let totalItems = 0;
    for (const items of this.fileToItems.values()) {
      totalItems += items.length;
    }
    return {
      files: this.fileToItems.size,
      totalItems,
    };
  }
}
