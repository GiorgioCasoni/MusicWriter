import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pngInfo } from '../../src/export/png-chunks';

/** The files of the project agree with each other: version, licence, name, icon. */
const read = (path: string): string => readFileSync(path, 'utf8');
const manifest = JSON.parse(read('package.json')) as { version: string; license: string; author: string };
const builder = read('electron-builder.yml');

describe('project files', () => {
  it('the version of package.json is the latest entry of the changelog', () => {
    const latest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(read('CHANGELOG.md'))?.[1];
    expect(latest).toBe(manifest.version);
  });

  it('the licence is PolyForm Noncommercial 1.0.0 everywhere, with the copyright of Giorgio Casoni', () => {
    expect(manifest.license).toBe('PolyForm-Noncommercial-1.0.0');
    expect(manifest.author).toBe('Giorgio Casoni');
    const licence = read('LICENSE.md');
    expect(licence.startsWith('Required Notice: Copyright 2026 Giorgio Casoni\n')).toBe(true);
    expect(licence).toContain('# PolyForm Noncommercial License 1.0.0');
    expect(builder).toContain('copyright: Copyright 2026 Giorgio Casoni');
    for (const file of ['README.md', 'LEGGIMI.md', 'CONTRIBUTING.md']) expect(read(file), file).toContain('LICENSE.md');
  });

  it('both readmes say that what users write is theirs and may be sold, and explain the unsigned packages', () => {
    const readme = read('README.md');
    expect(readme).toContain('What you write with Music Writer is yours');
    expect(readme).toMatch(/sell them included/);
    expect(readme).toContain('Run anyway');
    expect(readme).toContain('Open Anyway');
    const leggimi = read('LEGGIMI.md');
    expect(leggimi).toContain('Ciò che scrivi con Music Writer è tuo');
    expect(leggimi).toContain('anche venderli');
    expect(leggimi).toContain('Esegui comunque');
  });

  it('contributors grant their rights to the author', () => {
    expect(read('CONTRIBUTING.md')).toContain('I grant Giorgio Casoni a perpetual');
  });

  it('GEN-8: the packages have the app id, the document type and a square icon of 1024 px', () => {
    expect(builder).toContain('appId: io.github.giocasoni.musicwriter');
    expect(builder).toContain('productName: Music Writer');
    expect(builder).toMatch(/ext: mwr/);
    for (const target of ['nsis', 'dmg', 'AppImage', 'deb']) expect(builder).toContain(`target: ${target}`);
    expect(existsSync('build/icon.svg')).toBe(true);
    const icon = pngInfo(new Uint8Array(readFileSync('build/icon.png')));
    expect([icon.width, icon.height]).toEqual([1024, 1024]);
  });
});
