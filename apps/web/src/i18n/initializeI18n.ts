import { initializeGTSPA } from "gt-react";

import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "./locales";

// GT skips lookups for the source dialect. Give branded English its own target dialect
// so <T> and useGT resolve the same static templates as every other language.
const sourceDialect = "en-GB";
export const englishTarget = "en-US";
export const gtLocale = (locale: string) => (locale === DEFAULT_LOCALE ? englishTarget : locale);

async function loadTranslations(locale: string): Promise<unknown> {
  if (locale === sourceDialect) return {};
  const catalog = locale === englishTarget ? DEFAULT_LOCALE : locale;
  const module: { default: unknown } = await import(`./translations/${catalog}.json`);
  return module.default;
}

/** Sets up GT's singletons. `onLocaleRequest` receives GT's own locale changes. */
export function initializeI18n(onLocaleRequest: (locale: string) => void): void {
  void initializeGTSPA({
    defaultLocale: sourceDialect,
    locales: SUPPORTED_LOCALES.map(gtLocale),
    locale: englishTarget,
    loadTranslations,
    // GT's default drops a catalog from its cache after 60 s; call-time `m()` reads that cache.
    cacheExpiryTime: null,
    _reload: (state) => onLocaleRequest(state.locale),
  });
}
