import { describe, expect, it } from 'vitest';
import { libraryPositions } from './library';
import { addPersonalShape, type PersonalShape, readPersonalLibrary } from './personal';

const [am7, other] = libraryPositions('Am7', { kind: 'fretted', tuning: [64, 59, 55, 50, 45, 40] });
if (!am7 || !other) throw new Error('library');

describe('CHD-7: the personal library file', () => {
  it('reads valid positions and says when something was left out', () => {
    expect(readPersonalLibrary({ version: 1, shapes: [{ id: 'a', shape: am7 }] })).toEqual({
      shapes: [{ id: 'a', shape: am7 }],
      damaged: false,
    });
    expect(readPersonalLibrary({ version: 1, shapes: [{ id: 'a', shape: am7 }, { id: 'b' }] })).toEqual({
      shapes: [{ id: 'a', shape: am7 }],
      damaged: true,
    });
    expect(readPersonalLibrary({ version: 2, shapes: [] })).toEqual({ shapes: [], damaged: true });
    expect(readPersonalLibrary('nonsense')).toEqual({ shapes: [], damaged: true });
  });

  it('the newest comes first; saving the same position again moves it up', () => {
    let list: PersonalShape[] = [];
    list = addPersonalShape(list, { id: 'a', shape: am7 });
    list = addPersonalShape(list, { id: 'b', shape: other });
    expect(list.map((e) => e.id)).toEqual(['b', 'a']);
    list = addPersonalShape(list, { id: 'c', shape: am7 });
    expect(list.map((e) => e.id)).toEqual(['c', 'b']);
  });
});
