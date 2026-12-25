/**
 * Licences accepted for production dependencies (architecture § 3.10): MIT, ISC, BSD, Apache-2.0, MPL-2.0,
 * OFL-1.1 and equivalent permissive licences.
 */
export const ALLOWED_LICENSES = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'MPL-2.0',
  'OFL-1.1',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'Unlicense',
]);

/**
 * True if an SPDX expression is acceptable. `OR`: one acceptable alternative is enough;
 * `AND`: every part must be acceptable. Parentheses are supported; `WITH` exceptions are not accepted.
 */
export function isAllowedExpression(expression: string): boolean {
  if (expression.trim() === '') throw new Error('Empty licence expression');
  const tokens = expression
    .replace(/[()]/g, (p) => ` ${p} `)
    .trim()
    .split(/\s+/);
  let position = 0;

  const parseOr = (): boolean => {
    let result = parseAnd();
    while (tokens[position] === 'OR') {
      position++;
      const right = parseAnd();
      result = result || right;
    }
    return result;
  };
  const parseAnd = (): boolean => {
    let result = parseAtom();
    while (tokens[position] === 'AND') {
      position++;
      const right = parseAtom();
      result = result && right;
    }
    return result;
  };
  const parseAtom = (): boolean => {
    const token = tokens[position++];
    if (token === '(') {
      const inner = parseOr();
      if (tokens[position++] !== ')') throw new Error(`Unbalanced licence expression: ${expression}`);
      return inner;
    }
    if (token === undefined || ['AND', 'OR', 'WITH', ')'].includes(token)) {
      throw new Error(`Invalid licence expression: ${expression}`);
    }
    if (tokens[position] === 'WITH') {
      position += 2;
      return false;
    }
    return ALLOWED_LICENSES.has(token);
  };

  const result = parseOr();
  if (position !== tokens.length) throw new Error(`Invalid licence expression: ${expression}`);
  return result;
}

/** The licence declared in a package.json: the SPDX `license` field, or the legacy `licenses` array. */
export function declaredLicense(manifest: { license?: unknown; licenses?: unknown }): string | undefined {
  if (typeof manifest.license === 'string') return manifest.license;
  if (manifest.license && typeof manifest.license === 'object' && 'type' in manifest.license) {
    return String(manifest.license.type);
  }
  if (Array.isArray(manifest.licenses)) {
    const types = manifest.licenses.map((entry: unknown) =>
      entry && typeof entry === 'object' && 'type' in entry ? String(entry.type) : String(entry),
    );
    return types.length > 0 ? `(${types.join(' OR ')})` : undefined;
  }
  return undefined;
}
