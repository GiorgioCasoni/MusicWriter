import { describe, expect, it } from 'vitest';
import { isTrustedSender } from './trusted-sender';

describe('isTrustedSender', () => {
  it('accepts the production page and the local dev server', () => {
    expect(isTrustedSender('app://renderer/index.html', 'app://renderer/index.html')).toBe(true);
    expect(isTrustedSender('http://localhost:5173/', 'http://localhost:5173')).toBe(true);
  });

  it('refuses other hosts, schemes, ports and malformed URLs', () => {
    // Regression: URL.origin is "null" for custom schemes, so "app://evil" must not match.
    expect(isTrustedSender('app://evil/index.html', 'app://renderer/index.html')).toBe(false);
    expect(isTrustedSender('other://renderer/index.html', 'app://renderer/index.html')).toBe(false);
    expect(isTrustedSender('http://localhost:5174/', 'http://localhost:5173')).toBe(false);
    expect(isTrustedSender('https://example.invalid/', 'app://renderer/index.html')).toBe(false);
    expect(isTrustedSender('', 'app://renderer/index.html')).toBe(false);
  });
});
