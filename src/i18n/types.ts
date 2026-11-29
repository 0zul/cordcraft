export type Locale = string;

export type TranslationDictionary = {
  [key: string]: string | TranslationDictionary;
};

export interface I18nConfig {
  /** Default fallback locale if translation is missing (defaults to 'en-US') */
  defaultLocale?: Locale;
  /** Directory containing JSON locale files (e.g. './locales') */
  localesDir?: string;
  /** Pre-loaded translation dictionaries mapped by locale */
  translations?: Record<Locale, TranslationDictionary>;
}

export type InterpolationParams = Record<string, string | number | boolean | null | undefined>;
