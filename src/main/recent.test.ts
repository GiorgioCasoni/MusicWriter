import { describe, expect, it } from 'vitest';
import { MAX_RECENT, withRecent } from './recent';

describe('DOC-10: the recent files', () => {
  it('puts the newest first, keeps a file once and at most ten', () => {
    let list: string[] = [];
    for (let i = 0; i < 12; i += 1) list = withRecent(list, `/d/${String(i)}.mwr`, 'linux');
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]).toBe('/d/11.mwr');
    expect(list.at(-1)).toBe('/d/2.mwr');
    list = withRecent(list, '/d/5.mwr', 'linux');
    expect(list[0]).toBe('/d/5.mwr');
    expect(list.filter((p) => p === '/d/5.mwr')).toHaveLength(1);
    expect(list).toHaveLength(MAX_RECENT);
  });

  it('compares paths without case where the file system does', () => {
    expect(withRecent(['C:/Musica/A.mwr'], 'c:/musica/a.mwr', 'win32')).toEqual(['c:/musica/a.mwr']);
    expect(withRecent(['/m/A.mwr'], '/m/a.mwr', 'linux')).toEqual(['/m/a.mwr', '/m/A.mwr']);
  });
});
