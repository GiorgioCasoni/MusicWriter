import { describe, expect, it } from 'vitest';
import { resolveLanguage, SettingsPatchSchema, SettingsSchema } from './settings';

describe('GEN-1: interface language', () => {
  it('GEN-1: follows the system language when supported', () => {
    expect(resolveLanguage('system', ['it-IT', 'en-US'])).toBe('it');
    expect(resolveLanguage('system', ['en-GB'])).toBe('en');
    expect(resolveLanguage('system', ['fr-FR', 'it_CH'])).toBe('it');
  });

  it('GEN-1: falls back to English for unsupported or missing system languages', () => {
    expect(resolveLanguage('system', ['fr-FR', 'de'])).toBe('en');
    expect(resolveLanguage('system', [])).toBe('en');
  });

  it('GEN-1: an explicit choice wins over the system', () => {
    expect(resolveLanguage('en', ['it-IT'])).toBe('en');
    expect(resolveLanguage('it', ['en-US'])).toBe('it');
  });
});

describe('settings validation', () => {
  it('rejects unknown keys and values', () => {
    expect(SettingsSchema.safeParse({ language: 'it', theme: 'dark' }).success).toBe(true);
    expect(SettingsSchema.safeParse({ language: 'fr', theme: 'dark' }).success).toBe(false);
    expect(SettingsPatchSchema.safeParse({ theme: 'sepia' }).success).toBe(false);
    expect(SettingsPatchSchema.safeParse({ theme: 'dark', extra: true }).success).toBe(false);
  });
});
