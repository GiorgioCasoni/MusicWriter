import i18next, { type i18n } from 'i18next';
import type { Language } from '../settings';
import en from './en.json';
import it from './it.json';

/** English is the reference catalogue: every language must have exactly the same keys. */
export const resources = {
  en: { translation: en },
  it: { translation: it },
} as const satisfies Record<Language, { translation: typeof en }>;

/** Creates an independent i18next instance (one in main for menus, one in the renderer). */
export async function createI18n(language: Language): Promise<i18n> {
  const instance = i18next.createInstance();
  await instance.init({
    lng: language,
    fallbackLng: false,
    resources,
    // React and Electron menus escape text themselves.
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instance;
}
