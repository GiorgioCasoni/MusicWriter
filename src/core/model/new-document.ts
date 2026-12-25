/**
 * A new document with one score block (File › New): the chosen instruments, 4/4, C major
 * and four empty measures. The five starting points of DOC-1 are in `starting-points.ts`.
 */
import { type CatalogEntry, instrumentDefinition } from '../instruments/catalog';
import { FORMAT_VERSION, type MusicDocument, type Part, type ScoreBlock } from './schema';

export interface NewPart {
  entry: CatalogEntry;
  name: string;
  shortName: string;
}

export const NEW_DOCUMENT_MEASURES = 4;

/** The page of the examples: A4 portrait, 6.5 mm staves. */
export const DEFAULT_PAGE: MusicDocument['page'] = {
  size: 'A4',
  orientation: 'portrait',
  marginsMm: { top: 15, right: 14, bottom: 15, left: 14 },
  staffSizeMm: 6.5,
  textSizePt: 11,
  showPageNumbers: true,
};

export function createScoreDocument(parts: readonly NewPart[], measureCount = NEW_DOCUMENT_MEASURES): MusicDocument {
  if (parts.length === 0) throw new RangeError('A score needs at least one instrument');
  let counter = 0;
  const id = (prefix: string): string => `${prefix}${String(++counter)}`;
  const docId = id('doc');
  const blockId = id('b');
  const measures: ScoreBlock['measures'] = Array.from({ length: measureCount }, (_, i) =>
    i === 0 ? { id: id('m'), time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } } : { id: id('m') },
  );
  const instruments: MusicDocument['instruments'] = [];
  const scoreParts: Part[] = parts.map((p) => {
    const instrumentId = id('i');
    instruments.push({ id: instrumentId, ...instrumentDefinition(p.entry, p) });
    const rows = p.entry.clefs.map((clef) => ({ id: id('r'), clef }));
    return {
      id: id('p'),
      instrumentId,
      name: p.name,
      shortName: p.shortName,
      view: p.entry.view,
      showTabRhythm: false,
      visible: true,
      rows,
      measures: measures.map(() => ({
        rows: rows.map(() => ({
          voices: [
            {
              events: [
                {
                  id: id('e'),
                  type: 'rest' as const,
                  duration: { base: 1 as const, dots: 0 },
                  notes: [],
                  fullMeasureRest: true,
                },
              ],
              tuplets: [],
            },
          ],
          clefChanges: [],
        })),
      })),
    };
  });
  return {
    formatVersion: FORMAT_VERSION,
    id: docId,
    meta: { title: '', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' },
    page: structuredClone(DEFAULT_PAGE),
    instruments,
    shapes: [],
    blocks: [
      {
        id: blockId,
        type: 'score',
        measures,
        parts: scoreParts,
        groups: [],
        spans: [],
        showMeasureNumbers: true,
        showConcertPitch: false,
      },
    ],
  };
}
