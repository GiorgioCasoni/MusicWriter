import { expect, type Page, test } from '@playwright/test';
import { launchApp, type RunningApp } from '../support/app';
import { clickStaff, clickTab, laidOut, newScore, readDocument, typeFret } from '../support/score-input';

/** Writing on a tablature (interface § 2.4, TAB-1…TAB-10), with real pointer and key events. */

let run: RunningApp;
test.beforeEach(async () => {
  run = await launchApp({ language: 'it' });
});
test.afterEach(async () => {
  await run.close();
});

interface Pitch {
  step: string;
  alter: number;
  octave: number;
}
interface Note {
  id: string;
  pitch: Pitch;
  string: number;
  fret: number;
  dead?: boolean;
  ghost?: boolean;
  vibrato?: boolean;
  harmonic?: string;
  bend?: { kind: string; quarterTones: number };
}
interface Event {
  id: string;
  type: string;
  duration: { base: number; dots: number };
  notes: Note[];
}
interface Doc {
  instruments: { id: string; fretted?: { tuning: number[]; capo: number; frets: number } }[];
  blocks: {
    type: string;
    measures: { id: string }[];
    spans: { kind: string; fromEventId: string; toEventId: string }[];
    parts: { view: string; showTabRhythm: boolean; measures: { rows: { voices: { events: Event[] }[] }[] }[] }[];
  }[];
}

const doc = async (page: Page): Promise<Doc> => (await readDocument(page)) as unknown as Doc;
const score = async (page: Page) => {
  const block = (await doc(page)).blocks.find((b) => b.type === 'score');
  if (!block) throw new Error('no score');
  return block;
};
const events = async (page: Page, measure = 0): Promise<Event[]> =>
  (await score(page)).parts[0]?.measures[measure]?.rows[0]?.voices[0]?.events ?? [];
const firstNotes = async (page: Page): Promise<Note[]> => (await events(page))[0]?.notes ?? [];
const fretted = async (page: Page) => {
  const f = (await doc(page)).instruments[0]?.fretted;
  if (!f) throw new Error('not fretted');
  return f;
};
const heads = (page: Page) => page.evaluate(() => window.__musicWriterTest.heads());

/** Height of a written pitch on the staff of the first part, in page millimetres. */
async function staffY(page: Page, step: 'A' | 'G', octave: number): Promise<number> {
  const raw = (await readDocument(page)) as unknown as {
    blocks: { type: string; parts: { id: string; rows: { id: string }[] }[] }[];
  };
  const part = raw.blocks.find((b) => b.type === 'score')?.parts[0];
  const point = await page.evaluate((t) => window.__musicWriterTest.pointFor(t), {
    partId: part?.id ?? '',
    rowId: part?.rows[0]?.id ?? '',
    measureIndex: 0,
    pitch: { step, alter: 0, octave },
  });
  return point?.y ?? NaN;
}

test('TAB-1: seven strings; the open seventh string sounds B1, written B2', async () => {
  const { page } = run;
  await newScore(page, ['sevenStringGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 7 });
  await expect(page.getByTestId('string-status')).toHaveText('Corda 7');
  await typeFret(page, 0);
  expect(await firstNotes(page)).toMatchObject([{ string: 7, fret: 0, pitch: { step: 'B', alter: 0, octave: 2 } }]);
  expect((await fretted(page)).tuning).toEqual([64, 59, 55, 50, 45, 40, 35]);
  // The highest string is on top: string 1 is above string 7 on the page.
  const all = await heads(page);
  const tab = all.find((h) => h.onTab);
  await clickTab(page, { part: 0, measure: 0, string: 1, onset: [1, 4] });
  await typeFret(page, 0);
  const one = (await heads(page)).filter((h) => h.onTab).sort((a, b) => a.y - b.y);
  expect(one[0]?.y).toBeLessThan(tab?.y ?? 0);
});

test('TAB-2: click on the fifth string, type 1 2: 12 on the fifth string, A4 on the staff', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 5 });
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-fret', '12');
  await laidOut(page);
  const notes = await firstNotes(page);
  expect(notes).toMatchObject([{ string: 5, fret: 12, pitch: { step: 'A', alter: 0, octave: 4 } }]);
  // The staff head sits on the A4 space, the octave above the sound (guitar is written an octave up).
  const eventIdOf = (await events(page))[0]?.id;
  const head = (await heads(page)).find((h) => !h.onTab && h.eventId === eventIdOf);
  expect(head && Math.abs(head.y - (await staffY(page, 'A', 4)))).toBeLessThan(0.5);
  // Both digits are one undo step.
  await page.keyboard.press('Control+z');
  await laidOut(page);
  expect((await events(page))[0]?.type).toBe('rest');
});

test('TAB-2: a digit after 800 ms starts a new number', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 2 });
  await page.keyboard.press('1');
  await page.waitForTimeout(900);
  await page.keyboard.press('2');
  await laidOut(page);
  expect((await firstNotes(page))[0]).toMatchObject({ string: 2, fret: 2 });
});

test('TAB-3: a fret the instrument does not have is not written, and the cursor says so', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 1 });
  await page.keyboard.press('2');
  await page.keyboard.press('5');
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-refused', 'true');
  await expect(page.getByTestId('notice')).toContainText('24');
  await laidOut(page);
  expect((await firstNotes(page))[0]).toMatchObject({ string: 1, fret: 2 });
  // The next key clears the signal.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-refused', 'false');
});

test('TAB-4: ↑ ↓ change string, ← → move in time, Canc deletes, → past the end adds a measure', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 3 });
  await typeFret(page, 2);
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('string-status')).toHaveText('Corda 2');
  await typeFret(page, 3);
  expect((await firstNotes(page)).map((n) => [n.string, n.fret])).toEqual([
    [3, 2],
    [2, 3],
  ]);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-onset', '1/4');
  await typeFret(page, 5);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('tab-cursor')).toHaveAttribute('data-onset', '0/1');
  await page.keyboard.press('Delete');
  await laidOut(page);
  expect((await firstNotes(page)).map((n) => n.string)).toEqual([3]);
  // Walk to the end of the last of the four measures, then one step more.
  const before = (await score(page)).measures.length;
  for (let i = 0; i < 4 * 4; i++) await page.keyboard.press('ArrowRight');
  await laidOut(page);
  expect((await score(page)).measures.length).toBe(before + 1);
  await typeFret(page, 7);
  expect((await events(page, before))[0]?.notes[0]).toMatchObject({ string: 2, fret: 7 });
});

test('TAB-5: tablature only, staff only, or both; a fret from 12 to 10 moves the staff note a tone down', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 5 });
  await typeFret(page, 12);
  await page.waitForTimeout(900);
  await typeFret(page, 10);
  expect((await firstNotes(page))[0]?.pitch).toEqual({ step: 'G', alter: 0, octave: 4 });
  const id = (await events(page))[0]?.id;
  const head = (await heads(page)).find((h) => !h.onTab && h.eventId === id);
  expect(head && Math.abs(head.y - (await staffY(page, 'G', 4)))).toBeLessThan(0.5);
  const count = async (tab: boolean) => (await heads(page)).filter((h) => h.onTab === tab).length;
  expect([await count(false), await count(true)]).toEqual([1, 1]);
  await page.getByTestId('part-view').selectOption('tab');
  await laidOut(page, true);
  expect([await count(false), await count(true)]).toEqual([0, 1]);
  await page.getByTestId('part-view').selectOption('staff');
  await laidOut(page, true);
  expect([await count(false), await count(true)]).toEqual([1, 0]);
  await expect(page.getByTestId('tab-cursor')).toHaveCount(0);
  await page.getByTestId('part-view').selectOption('staff+tab');
  await laidOut(page, true);
  expect((await score(page)).parts[0]?.view).toBe('staff+tab');
});

test('TAB-6: tunings of the list, a custom one, and the capo', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 6 });
  await typeFret(page, 0);
  await page.getByTestId('open-tuning').click();
  const presets = await page.getByTestId('tuning-preset').locator('option').allTextContents();
  expect(presets).toEqual([
    'Standard (Mi La Re Sol Si Mi)',
    'Drop D',
    'Mezzo tono sotto',
    'DADGAD',
    'Open G',
    'Open D',
    'Personalizzata',
  ]);
  await page.getByTestId('tuning-preset').selectOption('dropD');
  await page.getByTestId('tuning-capo').selectOption('2');
  await page.getByTestId('tuning-keepFrets').check();
  await page.getByTestId('tuning-confirm').click();
  await laidOut(page);
  expect(await fretted(page)).toMatchObject({ tuning: [64, 59, 55, 50, 45, 38], capo: 2 });
  await expect(page.getByTestId('tuning-summary')).toHaveText('6 corde, capotasto: 2');
  // A custom tuning: string 1 down to D4, and a seventh string.
  await page.getByTestId('open-tuning').click();
  await page.getByTestId('tuning-string-1').selectOption('62');
  await page.getByTestId('tuning-add-string').click();
  await expect(page.getByTestId('tuning-preset')).toHaveValue('custom');
  await page.getByTestId('tuning-confirm').click();
  await laidOut(page);
  expect((await fretted(page)).tuning).toEqual([62, 59, 55, 50, 45, 38, 33]);
});

test('TAB-7: keep the frets or the sounds; the notes that cannot be played are listed first', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 6 });
  await typeFret(page, 0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('2');
  await page.keyboard.press('2');
  await laidOut(page);
  // Drop D, keeping the sounds: the open E becomes fret 2.
  await page.getByTestId('open-tuning').click();
  await page.getByTestId('tuning-preset').selectOption('dropD');
  await page.getByTestId('tuning-keepSounds').check();
  await expect(page.getByTestId('tuning-unplayable')).toHaveCount(0);
  await page.getByTestId('tuning-confirm').click();
  await laidOut(page);
  expect((await firstNotes(page))[0]).toMatchObject({ string: 6, fret: 2, pitch: { step: 'E', octave: 3 } });
  // Capo at 5, keeping the frets: fret 22 is past the neck. Listed, then removed on confirm.
  await page.getByTestId('open-tuning').click();
  await page.getByTestId('tuning-capo').selectOption('5');
  await page.getByTestId('tuning-keepFrets').check();
  await expect(page.getByTestId('tuning-unplayable')).toContainText('battuta 1: corda 5, tasto 22');
  await expect(page.getByTestId('tuning-confirm')).toHaveText('Applica e togli la nota');
  await page.getByTestId('tuning-confirm').click();
  await laidOut(page);
  expect((await events(page))[1]?.type).toBe('rest');
  expect((await firstNotes(page))[0]).toMatchObject({ string: 6, fret: 2 });
  // Undo brings everything back in one step.
  await page.keyboard.press('Control+z');
  await laidOut(page);
  expect((await events(page))[1]?.notes[0]).toMatchObject({ string: 5, fret: 22 });
});

test('TAB-8: H S B V P X L G A on the note under the cursor', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 3 });
  for (const fret of [5, 7, 9, 7]) {
    await typeFret(page, fret);
    await page.keyboard.press('ArrowRight');
  }
  await clickTab(page, { part: 0, measure: 0, string: 3 });
  await page.keyboard.press('h');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('s');
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('p');
  await page.keyboard.press('b');
  await page.keyboard.press('v');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('x');
  await page.keyboard.press('g');
  await page.keyboard.press('a');
  await page.keyboard.press('l');
  await laidOut(page);
  const [e0, e1, e2, e3] = await events(page);
  expect((await score(page)).spans.map((s) => [s.kind, s.fromEventId, s.toEventId])).toEqual([
    ['hammerPull', e0?.id, e1?.id],
    ['slide', e1?.id, e2?.id],
    ['palmMute', e1?.id, e2?.id],
    ['letRing', e3?.id, e3?.id],
  ]);
  expect(e2?.notes[0]).toMatchObject({ bend: { kind: 'bend', quarterTones: 4 }, vibrato: true });
  expect(e3?.notes[0]).toMatchObject({ dead: true, ghost: true, harmonic: 'natural' });
  // The properties panel changes the bend: release and amount.
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId('note-bend').selectOption('bendRelease');
  await page.getByTestId('note-bend-amount').selectOption('2');
  await laidOut(page);
  expect((await events(page))[2]?.notes[0]?.bend).toEqual({ kind: 'bendRelease', quarterTones: 2 });
  // The toolbar has the same techniques.
  await page.getByTestId('technique-vibrato').click();
  await laidOut(page);
  expect((await events(page))[2]?.notes[0]?.vibrato).toBeUndefined();
});

test('TAB-9: with tablature only, the rhythm under the numbers can be shown', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await clickTab(page, { part: 0, measure: 0, string: 1 });
  await typeFret(page, 3);
  await expect(page.getByTestId('tab-rhythm')).toHaveCount(0);
  await page.getByTestId('part-view').selectOption('tab');
  await page.getByTestId('tab-rhythm').check();
  await laidOut(page, true);
  expect((await score(page)).parts[0]).toMatchObject({ view: 'tab', showTabRhythm: true });
  // Stems are drawn under the numbers.
  const stems = await page.locator('.page-svg .vf-stem').count();
  expect(stems).toBeGreaterThan(0);
});

test('TAB-10: a note from the staff takes the free string with the lowest fret; Alt + arrows move it', async () => {
  const { page } = run;
  await newScore(page, ['electricGuitar']);
  await page.getByTestId('mode-write').click();
  await clickStaff(page, { part: 0, measure: 0, pitch: ['B', 4] });
  expect((await firstNotes(page))[0]).toMatchObject({ string: 2, fret: 0 });
  await clickStaff(page, { part: 0, measure: 0, pitch: ['G', 4] });
  expect((await firstNotes(page)).map((n) => [n.string, n.fret])).toEqual([
    [3, 0],
    [2, 0],
  ]);
  await clickTab(page, { part: 0, measure: 0, string: 2 });
  await page.keyboard.press('Alt+ArrowDown');
  await laidOut(page);
  // String 3 is taken by G: B3 goes to string 4 at fret 9, and the cursor follows it.
  expect((await firstNotes(page)).map((n) => [n.string, n.fret])).toEqual([
    [3, 0],
    [4, 9],
  ]);
  await expect(page.getByTestId('string-status')).toHaveText('Corda 4');
  await page.keyboard.press('Alt+ArrowUp');
  await laidOut(page);
  expect((await firstNotes(page)).map((n) => [n.string, n.fret])).toEqual([
    [3, 0],
    [2, 0],
  ]);
  // The properties panel offers the strings that can play the note.
  await page.getByTestId('note-string').selectOption('5');
  await laidOut(page);
  expect((await firstNotes(page)).find((n) => n.pitch.step === 'B')).toMatchObject({ string: 5, fret: 14 });
});
