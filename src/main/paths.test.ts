import { describe, expect, it } from 'vitest';
import { documentArgument, documentStem, numberedPaths } from './paths';

describe('export and document paths', () => {
  it('finds the document passed on the command line', () => {
    expect(documentArgument(['electron', '.', 'C:/music/song.MWR'])).toBe('C:/music/song.MWR');
    expect(documentArgument(['app.exe', '--flag', 'x.txt'])).toBeUndefined();
    expect(documentArgument(['app', '--open=a.mwr'])).toBeUndefined();
  });

  it('EXP-2: one page keeps the chosen name', () => {
    expect(numberedPaths('/out/song.png', 1)).toEqual(['/out/song.png']);
  });

  it('EXP-2: several pages give numbered files that sort in order', () => {
    expect(numberedPaths('/out/song.png', 3)).toEqual(['/out/song-1.png', '/out/song-2.png', '/out/song-3.png']);
    const many = numberedPaths('/out/song.png', 12);
    expect(many[0]).toBe('/out/song-01.png');
    expect(many[11]).toBe('/out/song-12.png');
    expect(numberedPaths('/out/song', 1)).toEqual(['/out/song.png']);
  });

  it('EXP-1: the suggested export name is the file name without folder or extension', () => {
    expect(documentStem('C:/music/My song.mwr')).toBe('My song');
    expect(documentStem('/home/g/canzone.MWR')).toBe('canzone');
  });
});
