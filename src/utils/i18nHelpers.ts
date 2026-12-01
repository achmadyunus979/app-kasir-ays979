import type { UserRole } from '../types/pos';

export type AppLanguage = 'id' | 'en';

export const APP_LANGUAGE_STORAGE_KEY = 'ayspos_app_language_v1';
export const DEFAULT_APP_LANGUAGE: AppLanguage = 'id';

export function normalizeAppLanguage(value: unknown): AppLanguage {
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase();
    if (clean === 'en' || clean.startsWith('en-')) return 'en';
    if (clean === 'id' || clean.startsWith('id-')) return 'id';
  }
  return DEFAULT_APP_LANGUAGE;
}

export function getNextAppLanguage(current: AppLanguage): AppLanguage {
  return current === 'id' ? 'en' : 'id';
}

export function getSavedAppLanguage(): AppLanguage {
  if (typeof window === 'undefined') return DEFAULT_APP_LANGUAGE;
  try {
    return normalizeAppLanguage(window.localStorage.getItem(APP_LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_APP_LANGUAGE;
  }
}

export function persistAppLanguage(lang: AppLanguage): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang;
  }
}

export function translateText(lang: AppLanguage, idText: string, enText: string): string {
  return lang === 'en' ? enText : idText;
}

export function getLocalizedRoleLabel(
  lang: AppLanguage,
  role: UserRole,
  variant: 'full' | 'short' = 'full'
): string {
  if (role === 'PEMILIK') {
    if (lang === 'en') {
      return variant === 'short' ? 'Owner' : 'Owner (Developer)';
    }
    return variant === 'short' ? 'Pemilik' : 'Pemilik (Developer)';
  }
  return 'Admin';
}
