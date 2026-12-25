import { z } from 'zod';

export const LANGUAGES = ['it', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** How note and chord names are written (CHD-11): as the interface language, or chosen. */
export const NOTE_NAMES = ['international', 'italian'] as const;
export type NoteNames = (typeof NOTE_NAMES)[number];

export const SettingsSchema = z.strictObject({
  language: z.enum(['system', ...LANGUAGES]),
  theme: z.enum(['system', 'light', 'dark']),
  /** Added after the first settings files: older files do not have it. */
  noteNames: z.enum(['language', ...NOTE_NAMES]).default('language'),
});
export type Settings = z.infer<typeof SettingsSchema>;
export type LanguagePreference = Settings['language'];
export type ThemePreference = Settings['theme'];

export const SettingsPatchSchema = SettingsSchema.partial();
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>;

export const DEFAULT_SETTINGS: Settings = { language: 'system', theme: 'system', noteNames: 'language' };

/** Note names in use: the chosen ones, otherwise Italian for the Italian interface and international otherwise. */
export const resolveNoteNames = (preference: Settings['noteNames'], language: Language): NoteNames =>
  preference !== 'language' ? preference : language === 'it' ? 'italian' : 'international';

/**
 * Picks the interface language: the explicit preference, otherwise the first supported
 * language among the system's preferred ones, otherwise English (GEN-1).
 */
export function resolveLanguage(preference: LanguagePreference, systemLocales: readonly string[]): Language {
  if (preference !== 'system') return preference;
  for (const locale of systemLocales) {
    const base = locale.toLowerCase().split(/[-_]/)[0];
    const match = LANGUAGES.find((language) => language === base);
    if (match) return match;
  }
  return 'en';
}

/** What the renderer receives: the stored preferences and the language actually in use. */
export interface SettingsState {
  settings: Settings;
  language: Language;
  noteNames: NoteNames;
}
