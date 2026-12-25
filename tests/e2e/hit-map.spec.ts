import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';
import { EXAMPLES, exampleText, openText } from '../support/documents';

interface Note {
  id: string;
  string?: number;
}
interface EventJson {
  id: string;
  notes?: Note[];
}

/** Every event of a document by id, found anywhere in its JSON. */
function eventsById(json: unknown): Map<string, EventJson> {
  const events = new Map<string, EventJson>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      if (typeof record['id'] === 'string' && typeof record['type'] === 'string' && 'duration' in record) {
        events.set(record['id'], record as unknown as EventJson);
      }
      Object.values(record).forEach(walk);
    }
  };
  walk(json);
  return events;
}

for (const example of EXAMPLES) {
  test(`DOC-4: in ${example}, the centre of every head maps back to its event`, async () => {
    const { page, close } = await launchApp({ theme: 'light', language: 'en' });
    try {
      const text = await exampleText(example);
      await openText(page, text, `${example}.mwr`);
      const events = eventsById(JSON.parse(text));
      const heads = await page.evaluate(() => window.__musicWriterTest.heads());
      expect(heads.length).toBeGreaterThan(10);
      for (const head of heads) {
        const label = `${head.eventId}${head.onTab ? ' (tab)' : ''} on page ${head.page}`;
        expect(events.has(head.eventId), label).toBe(true);

        const hit = await page.evaluate(([n, x, y]) => window.__musicWriterTest.hit(n, x, y), [
          head.page,
          head.x,
          head.y,
        ] as const);
        expect(hit, label).toMatchObject({ kind: 'head', eventId: head.eventId, onTab: head.onTab });
        if (head.noteIndex !== undefined) expect(hit, label).toMatchObject({ noteIndex: head.noteIndex });

        // Without heads, a fret number lies on the string of its note (tablature hit test, § 5.6).
        if (head.onTab && head.noteIndex !== undefined) {
          const staff = await page.evaluate(([n, x, y]) => window.__musicWriterTest.hit(n, x, y, true), [
            head.page,
            head.x,
            head.y,
          ] as const);
          const expected = events.get(head.eventId)?.notes?.[head.noteIndex]?.string;
          expect(staff, label).toMatchObject({ kind: 'staff', tab: true, string: expected });
        }
      }
    } finally {
      await close();
    }
  });
}
