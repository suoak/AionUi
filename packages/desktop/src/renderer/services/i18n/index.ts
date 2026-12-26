import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { configService } from '@/common/config/configService';
import { ipcBridge } from '@/common';
import i18nConfig from '@/common/config/i18n-config.json';
import {
  DEFAULT_LANGUAGE,
  normalizeLanguageCode,
  mergeWithFallback,
  ensureAndSwitch,
  type SupportedLanguage,
} from '@/common/config/i18n';
import { applyDocumentDirection } from './direction';

// Only the fallback locale is statically imported into the renderer entry chunk.
// All other locales are code-split into per-language Vite chunks and loaded on
// demand, keeping ~4.5 MB of unused locale JSON out of the cold-start bundle.
import enUS from './locales/en-US/index';
export type { I18nKey, I18nModule } from './i18n-keys';

// Re-exports
export { normalizeLanguageCode } from '@/common/config/i18n';
export type { SupportedLanguage } from '@/common/config/i18n';

export const supportedLanguages = i18nConfig.supportedLanguages;

type LocaleModule = { default: Record<string, unknown> };
type LocaleLoader = () => Promise<LocaleModule>;

const localeLoaders: Record<string, LocaleLoader> = {
  'zh-CN': () => import('./locales/zh-CN/index'),
  'ja-JP': () => import('./locales/ja-JP/index'),
  'zh-TW': () => import('./locales/zh-TW/index'),
  'ko-KR': () => import('./locales/ko-KR/index'),
  'tr-TR': () => import('./locales/tr-TR/index'),
  'ru-RU': () => import('./locales/ru-RU/index'),
  'uk-UA': () => import('./locales/uk-UA/index'),
  'pt-BR': () => import('./locales/pt-BR/index'),
  'de-DE': () => import('./locales/de-DE/index'),
  'es-ES': () => import('./locales/es-ES/index'),
  'fr-FR': () => import('./locales/fr-FR/index'),
  'fa-IR': () => import('./locales/fa-IR/index'),
};

const fallbackLocale = enUS as Record<string, unknown>;

// Cache for loaded translations
const loadedTranslations = new Map<string, Record<string, unknown>>([[DEFAULT_LANGUAGE, fallbackLocale]]);

function getLocalStorageLanguageHint(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('i18nextLng');
}

function getInjectedLanguageHint(): string | null {
  if (typeof window === 'undefined') return null;
  const language = window.__initialLanguage;
  return typeof language === 'string' && language.trim() !== '' ? language : null;
}

function getElectronSystemLanguageHint(): string | null {
  if (typeof window === 'undefined' || !window.electronAPI) return null;
  return navigator.language || null;
}

function getInitialLanguage(): SupportedLanguage {
  const backendStartupFailed =
    typeof window !== 'undefined' && (window as Window & { __backendStartupFailed?: boolean }).__backendStartupFailed;
  const localStorageLanguage = getLocalStorageLanguageHint();
  const injectedLanguage = getInjectedLanguageHint();
  const systemLanguage = backendStartupFailed ? getElectronSystemLanguageHint() : null;
  const hint = backendStartupFailed
    ? injectedLanguage || localStorageLanguage || systemLanguage
    : localStorageLanguage || injectedLanguage;
  return normalizeLanguageCode(hint || DEFAULT_LANGUAGE);
}

async function loadLocaleModules(locale: string): Promise<Record<string, unknown>> {
  const normalized = normalizeLanguageCode(locale);
  const cached = loadedTranslations.get(normalized);
  if (cached) return cached;

  const loader = localeLoaders[normalized];
  if (!loader) return fallbackLocale;

  const mod = await loader();
  const merged = mergeWithFallback(fallbackLocale, mod.default as Record<string, unknown>);
  loadedTranslations.set(normalized, merged);
  return merged;
}

export const initialLanguage = getInitialLanguage();

// Initialize i18n with fallback synchronously, then load only the active initial
// locale chunk asynchronously (awaited by main.tsx before first paint to avoid FOUC).
// NOTE: We intentionally do NOT use i18next-browser-languagedetector here.
// In WebUI mode the browser's localStorage is on a different origin than the
// Electron renderer, so the detector would read the wrong (or missing) value
// and fall back to navigator.language, causing a language mismatch (Issue #1176).
const i18nInitPromise = i18n
  .use(initReactI18next)
  .init({
    resources: {
      [DEFAULT_LANGUAGE]: {
        translation: fallbackLocale,
      },
    },
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    debug: false,
    interpolation: { escapeValue: false },
  })
  .catch((error: Error) => {
    console.error('Failed to initialize i18n:', error);
  });

export const initialLocaleReady: Promise<void> = (async () => {
  await i18nInitPromise;
  if (initialLanguage !== DEFAULT_LANGUAGE) {
    await ensureAndSwitch(i18n, initialLanguage, loadLocaleModules);
  }
})().catch((error) => {
  console.error('Failed to load initial locale:', error);
});

// Load authoritative language from configService (single source of truth).
// Wait until configService.whenReady() so we observe the authoritative value
// fetched from the backend rather than the empty cache that exists during
// module load.
async function initLanguage(): Promise<void> {
  try {
    await configService.whenReady();
    const savedLanguage = configService.get('language');
    const language = savedLanguage || normalizeLanguageCode(navigator.language || DEFAULT_LANGUAGE);
    await ensureAndSwitch(i18n, language, loadLocaleModules);
    // Sync to localStorage so next page load can use it as a fast hint
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('i18nextLng', normalizeLanguageCode(language));
    }
  } catch (error) {
    console.error('Failed to initialize language:', error);
  }
}

// Listen for language changes and lazy load translations
i18n.on('languageChanged', async (lang: string) => {
  const normalizedLang = normalizeLanguageCode(lang);
  if (i18n.hasResourceBundle(normalizedLang, 'translation')) return;

  try {
    const translation = await loadLocaleModules(normalizedLang);
    i18n.addResourceBundle(normalizedLang, 'translation', translation, true, true);
  } catch (error) {
    console.error(`Failed to load language ${normalizedLang}:`, error);
  }
});

i18n.on('languageChanged', (lang: string) => {
  applyDocumentDirection(lang);
});
applyDocumentDirection(initialLanguage);

// Initialize on module load
void initLanguage();

// Listen for language changes broadcast by the main process (from other renderers).
// This enables real-time sync between desktop and WebUI — when one changes language,
// the other updates immediately without requiring a restart.
ipcBridge.systemSettings.languageChanged.on(async ({ language }) => {
  const normalized = normalizeLanguageCode(language);
  // Skip if already on this language (we're the one who triggered the change)
  if (i18n.language === normalized) return;
  await ensureAndSwitch(i18n, normalized, loadLocaleModules);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('i18nextLng', normalized);
  }
});

/**
 * Change language with lazy loading.
 */
export async function changeLanguage(lang: string): Promise<void> {
  await ensureAndSwitch(i18n, lang, loadLocaleModules);
  const normalized = normalizeLanguageCode(lang);
  await configService.set('language', normalized);
  // Keep localStorage in sync so WebUI can use it as a fast hint on next load
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('i18nextLng', normalized);
  }
  // Notify main process to sync i18n (for tray menu, etc.)
  ipcBridge.systemSettings.changeLanguage.invoke({ language: normalized }).catch(() => {});
}

// Clear translation cache (useful for development/testing)
export function clearTranslationCache(): void {
  loadedTranslations.clear();
  loadedTranslations.set(DEFAULT_LANGUAGE, fallbackLocale);
}

// Get loaded languages
export function getLoadedLanguages(): string[] {
  return Array.from(loadedTranslations.keys());
}

export default i18n;
