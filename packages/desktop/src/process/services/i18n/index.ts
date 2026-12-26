/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import i18n from 'i18next';
import { ProcessConfig } from '@process/utils/initStorage';
import { DEFAULT_LANGUAGE, normalizeLanguageCode, mergeWithFallback, ensureAndSwitch } from '@/common/config/i18n';

// Only the fallback locale is statically bundled into the main entry chunk.
// All other locales are code-split into separate Vite chunks in out/main/chunks/
// and loaded on demand, avoiding ~4.8 MB of unused JSON parsing on cold start.
import enUS from '@renderer/services/i18n/locales/en-US/index';
export { readStoredLanguage } from './languagePreference';

type LocaleModule = { default: Record<string, unknown> };
type LocaleLoader = () => Promise<LocaleModule>;

const localeLoaders: Record<string, LocaleLoader> = {
  'zh-CN': () => import('@renderer/services/i18n/locales/zh-CN/index'),
  'ja-JP': () => import('@renderer/services/i18n/locales/ja-JP/index'),
  'zh-TW': () => import('@renderer/services/i18n/locales/zh-TW/index'),
  'ko-KR': () => import('@renderer/services/i18n/locales/ko-KR/index'),
  'tr-TR': () => import('@renderer/services/i18n/locales/tr-TR/index'),
  'ru-RU': () => import('@renderer/services/i18n/locales/ru-RU/index'),
  'uk-UA': () => import('@renderer/services/i18n/locales/uk-UA/index'),
  'pt-BR': () => import('@renderer/services/i18n/locales/pt-BR/index'),
  'de-DE': () => import('@renderer/services/i18n/locales/de-DE/index'),
  'es-ES': () => import('@renderer/services/i18n/locales/es-ES/index'),
  'fr-FR': () => import('@renderer/services/i18n/locales/fr-FR/index'),
  'fa-IR': () => import('@renderer/services/i18n/locales/fa-IR/index'),
};

const fallbackData = enUS as Record<string, unknown>;
const loadedLocales = new Map<string, Record<string, unknown>>([[DEFAULT_LANGUAGE, fallbackData]]);

async function getLocaleModules(locale: string): Promise<Record<string, unknown>> {
  const normalized = normalizeLanguageCode(locale);
  const cached = loadedLocales.get(normalized);
  if (cached) return cached;

  const loader = localeLoaders[normalized];
  if (!loader) return fallbackData;

  const mod = await loader();
  const merged = mergeWithFallback(fallbackData, mod.default as Record<string, unknown>);
  loadedLocales.set(normalized, merged);
  return merged;
}

/** Resolves when i18n is fully initialized with the user's language */
export const i18nReady = (async (): Promise<void> => {
  await i18n.init({
    resources: {
      [DEFAULT_LANGUAGE]: { translation: fallbackData },
    },
    fallbackLng: DEFAULT_LANGUAGE,
    debug: false,
    interpolation: { escapeValue: false },
  });

  const language = await ProcessConfig.get('language');
  if (language) {
    await ensureAndSwitch(i18n, language, getLocaleModules);
  }
})().catch((error) => {
  console.error('[Main Process] Failed to initialize i18n:', error);
});

/**
 * Set initial language (called after storage is ready)
 */
export async function setInitialLanguage(language: string | undefined): Promise<void> {
  await i18nReady;
  if (language) {
    await ensureAndSwitch(i18n, language, getLocaleModules);
  }
}

/**
 * Change language
 */
export async function changeLanguage(language: string): Promise<void> {
  await i18nReady;
  await ensureAndSwitch(i18n, language, getLocaleModules);
}

export { normalizeLanguageCode };
export default i18n;
