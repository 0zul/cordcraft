import * as fs from 'node:fs';
import * as path from 'node:path';
import type { I18nConfig, InterpolationParams, Locale, TranslationDictionary } from './types.js';

export class I18nManager {
  public defaultLocale: Locale;
  private dictionaries: Map<Locale, TranslationDictionary> = new Map();

  constructor(config: I18nConfig = {}) {
    this.defaultLocale = config.defaultLocale ?? 'en-US';

    if (config.translations) {
      this.load(config.translations);
    }

    if (config.localesDir) {
      this.loadFromDir(config.localesDir);
    }
  }

  /**
   * Load translation dictionaries programmatically.
   */
  load(translations: Record<Locale, TranslationDictionary>): this {
    for (const [locale, dict] of Object.entries(translations)) {
      const existing = this.dictionaries.get(locale) ?? {};
      this.dictionaries.set(locale, this.deepMerge(existing, dict));
    }
    return this;
  }

  /**
   * Recursively load all `.json` files from a directory into translation dictionaries.
   * File name (without extension) is treated as the locale code (e.g. `en-US.json`, `es-ES.json`).
   */
  loadFromDir(dirPath: string): this {
    const resolved = path.isAbsolute(dirPath) ? dirPath : path.resolve(process.cwd(), dirPath);
    if (!fs.existsSync(resolved)) {
      return this;
    }

    const files = fs.readdirSync(resolved);
    for (const file of files) {
      if (file.endsWith('.json')) {
        const locale = path.basename(file, '.json');
        try {
          const content = fs.readFileSync(path.join(resolved, file), 'utf-8');
          const dict = JSON.parse(content);
          this.load({ [locale]: dict });
        } catch (err) {
          console.error(`[i18n] Error loading translation file "${file}":`, err);
        }
      }
    }
    return this;
  }

  /**
   * Translate a key into the specified locale with parameter interpolation.
   */
  translate(locale: Locale, key: string, params?: InterpolationParams): string {
    const targetDict = this.dictionaries.get(locale);
    let template = targetDict ? this.getNestedKey(targetDict, key) : undefined;

    // Fallback to defaultLocale if missing in target locale
    if (template === undefined && locale !== this.defaultLocale) {
      const defaultDict = this.dictionaries.get(this.defaultLocale);
      template = defaultDict ? this.getNestedKey(defaultDict, key) : undefined;
    }

    // If still not found, return the key itself
    if (template === undefined) {
      return key;
    }

    return this.interpolate(template, params);
  }

  /**
   * Shortcut alias for translate.
   */
  t(locale: Locale, key: string, params?: InterpolationParams): string {
    return this.translate(locale, key, params);
  }

  /**
   * Detect and resolve user's or server's preferred locale from an interaction or context.
   */
  resolveLocale(ctxOrInteraction: any): Locale {
    if (!ctxOrInteraction) return this.defaultLocale;

    // 1. Explicit guild override if set on context
    if (ctxOrInteraction.guildLocale && typeof ctxOrInteraction.guildLocale === 'string') {
      if (this.dictionaries.has(ctxOrInteraction.guildLocale)) {
        return ctxOrInteraction.guildLocale;
      }
    }

    // 2. User client locale
    const userLocale =
      ctxOrInteraction.locale ??
      ctxOrInteraction.interaction?.locale;

    if (userLocale && this.dictionaries.has(userLocale)) {
      return userLocale;
    }

    // 3. Discord server default locale
    const serverLocale =
      ctxOrInteraction.guildLocale ??
      ctxOrInteraction.interaction?.guildLocale;

    if (serverLocale && this.dictionaries.has(serverLocale)) {
      return serverLocale;
    }

    return this.defaultLocale;
  }

  /**
   * List all currently registered locale codes.
   */
  getAvailableLocales(): Locale[] {
    return Array.from(this.dictionaries.keys());
  }

  private getNestedKey(dict: TranslationDictionary, key: string): string | undefined {
    const parts = key.split('.');
    let current: any = dict;

    for (const part of parts) {
      if (current === undefined || current === null || typeof current !== 'object') {
        return undefined;
      }
      current = current[part];
    }

    return typeof current === 'string' ? current : undefined;
  }

  private interpolate(template: string, params?: InterpolationParams): string {
    if (!params) return template;

    // Replace {{variable}} and {variable}
    return template.replace(/\{{1,2}([a-zA-Z0-9_]+)\}{1,2}/g, (match, paramName) => {
      const val = params[paramName];
      return val !== undefined && val !== null ? String(val) : match;
    });
  }

  private deepMerge(target: any, source: any): any {
    const output = { ...target };
    if (typeof target === 'object' && typeof source === 'object') {
      for (const key of Object.keys(source)) {
        if (typeof source[key] === 'object' && source[key] !== null && !Array.isArray(source[key])) {
          if (!(key in target)) {
            output[key] = source[key];
          } else {
            output[key] = this.deepMerge(target[key], source[key]);
          }
        } else {
          output[key] = source[key];
        }
      }
    }
    return output;
  }
}
