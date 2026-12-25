import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../settings';
import { createI18n, resources } from './index';

/** Flattens a nested catalogue into dotted keys: { a: { b: 'x' } } -> { 'a.b': 'x' }. */
function flatten(catalogue: object, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(catalogue).flatMap(([key, value]: [string, unknown]) =>
      value !== null && typeof value === 'object'
        ? Object.entries(flatten(value, `${prefix}${key}.`))
        : [[`${prefix}${key}`, value]],
    ),
  );
}

describe('GEN-1: translations', () => {
  const english = flatten(resources.en.translation);

  it.each(LANGUAGES)('GEN-1: %s has exactly the keys of the English catalogue', (language) => {
    expect(Object.keys(flatten(resources[language].translation)).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(LANGUAGES)('GEN-1: every %s text is a non-empty string', (language) => {
    for (const [key, value] of Object.entries(flatten(resources[language].translation))) {
      expect(typeof value === 'string' && value.trim().length > 0, key).toBe(true);
    }
  });

  it.each(LANGUAGES)('GEN-1: %s uses the same placeholders as English', (language) => {
    const placeholders = (text: unknown) => [...String(text).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    const catalogue = flatten(resources[language].translation);
    for (const [key, value] of Object.entries(english))
      expect(placeholders(catalogue[key]), key).toEqual(placeholders(value));
  });

  it('GEN-1: an instance translates with interpolation', async () => {
    const it18n = await createI18n('it');
    expect(it18n.t('page.label', { number: 2 })).toBe('Pagina 2');
    await it18n.changeLanguage('en');
    expect(it18n.t('panel.properties')).toBe('Properties');
  });
});
