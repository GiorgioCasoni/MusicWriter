import { describe, expect, it } from 'vitest';
import { headingAnchors, headingSlug, isExternal, markdownLinks, splitTarget } from './docs-links.ts';

describe('check:docs', () => {
  it('finds links and images, with their line, but not inside code', () => {
    const text = [
      'See [the guide](docs/getting-started.md) and ![icon](build/icon.png "Icon").',
      'Inline `[not](a-link.md)` code.',
      '```',
      '[not](either.md)',
      '```',
      '[after](#a-heading)',
    ].join('\n');
    expect(markdownLinks(text)).toEqual([
      { line: 1, target: 'docs/getting-started.md' },
      { line: 1, target: 'build/icon.png' },
      { line: 6, target: '#a-heading' },
    ]);
  });

  it('leaves web addresses and e-mails to the browser', () => {
    expect(isExternal('https://github.com/CoderLine/alphaTab')).toBe(true);
    expect(isExternal('mailto:someone@example.com')).toBe(true);
    expect(isExternal('docs/installation.md')).toBe(false);
    expect(isExternal('#licence')).toBe(false);
  });

  it('gives headings the anchors GitHub gives them', () => {
    expect(headingSlug('2.7 Keyboard shortcuts')).toBe('27-keyboard-shortcuts');
    expect(headingSlug('Linux: .deb package')).toBe('linux-deb-package');
    expect(headingSlug('The `.mwr` files')).toBe('the-mwr-files');
    expect(headingSlug('Già fatto')).toBe('già-fatto');
    expect([...headingAnchors('# A\n## Notes\n## Notes\n```\n# not a heading\n```')]).toEqual([
      'a',
      'notes',
      'notes-1',
    ]);
  });

  it('splits a target into a path and an anchor', () => {
    expect(splitTarget('02-interface.md#27-keyboard-shortcuts')).toEqual({
      path: '02-interface.md',
      anchor: '27-keyboard-shortcuts',
    });
    expect(splitTarget('#install-the-package')).toEqual({ path: '', anchor: 'install-the-package' });
    expect(splitTarget('../LICENSE.md')).toEqual({ path: '../LICENSE.md', anchor: undefined });
  });
});
