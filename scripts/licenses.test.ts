import { describe, expect, it } from 'vitest';
import { declaredLicense, isAllowedExpression } from './licenses.ts';

describe('check:licenses', () => {
  it('accepts permissive licences and expressions made of them', () => {
    expect(isAllowedExpression('MIT')).toBe(true);
    expect(isAllowedExpression('MPL-2.0')).toBe(true);
    expect(isAllowedExpression('OFL-1.1')).toBe(true);
    expect(isAllowedExpression('(MIT OR Apache-2.0)')).toBe(true);
    expect(isAllowedExpression('MIT AND BSD-3-Clause')).toBe(true);
    expect(isAllowedExpression('(GPL-3.0-only OR MIT)')).toBe(true);
  });

  it('refuses copyleft, unknown, proprietary and partially acceptable licences', () => {
    expect(isAllowedExpression('GPL-3.0-only')).toBe(false);
    expect(isAllowedExpression('LGPL-2.1-or-later')).toBe(false);
    expect(isAllowedExpression('UNLICENSED')).toBe(false);
    expect(isAllowedExpression('MIT AND GPL-2.0-only')).toBe(false);
    expect(isAllowedExpression('Apache-2.0 WITH LLVM-exception')).toBe(false);
  });

  it('rejects malformed expressions instead of guessing', () => {
    expect(() => isAllowedExpression('(MIT OR')).toThrow();
    expect(() => isAllowedExpression('')).toThrow();
    // Not SPDX: reported as a problem by check-licenses.ts.
    expect(() => isAllowedExpression('SEE LICENSE IN LICENSE.txt')).toThrow();
  });

  it('reads the licence from current and legacy package.json fields', () => {
    expect(declaredLicense({ license: 'ISC' })).toBe('ISC');
    expect(declaredLicense({ license: { type: 'MIT' } })).toBe('MIT');
    expect(declaredLicense({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('(MIT OR Apache-2.0)');
    expect(declaredLicense({})).toBeUndefined();
  });
});
