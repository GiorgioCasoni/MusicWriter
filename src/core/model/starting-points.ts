/**
 * The five starting points of a new document (DOC-1). The choice decides only the first
 * blocks: every document has the same page and the same empty title fields.
 */
import { newDiagramsBlock, newProgressionBlock } from '../commands/chords';
import { newLyricsBlock } from '../commands/lyrics';
import { CATALOG } from '../instruments/catalog';
import { createScoreDocument, DEFAULT_PAGE, type NewPart } from './new-document';
import { FORMAT_VERSION, type MusicDocument } from './schema';

export const STARTING_POINTS = ['score', 'tablature', 'chords', 'song', 'empty'] as const;
export type StartingPoint = (typeof STARTING_POINTS)[number];

/** The words a starting point writes in the document, in the language of the interface. */
export interface StartingWords {
  /** Name and short name of the guitar of a tablature. */
  guitar: { name: string; shortName: string };
  /** Label of the first section of a song. */
  verse: string;
}

/** A document with no blocks yet. */
export function emptyDocument(): MusicDocument {
  return {
    formatVersion: FORMAT_VERSION,
    id: 'doc1',
    meta: { title: '', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' },
    page: structuredClone(DEFAULT_PAGE),
    instruments: [],
    shapes: [],
    blocks: [],
  };
}

/**
 * A new document. `parts` are the instruments chosen for a score; the other starting points need none.
 */
export function createStartingDocument(
  start: StartingPoint,
  words: StartingWords,
  parts: readonly NewPart[] = [],
): MusicDocument {
  switch (start) {
    case 'score':
      return createScoreDocument(parts);
    case 'tablature': {
      // A six-string guitar, tablature only with the rhythm under the numbers, 4/4 and four measures.
      const doc = createScoreDocument([{ entry: CATALOG.acousticGuitar, ...words.guitar }]);
      for (const block of doc.blocks) {
        if (block.type !== 'score') continue;
        for (const part of block.parts) {
          part.view = 'tab';
          part.showTabRhythm = true;
        }
      }
      return doc;
    }
    case 'chords': {
      let n = 0;
      const doc = emptyDocument();
      doc.blocks = [newDiagramsBlock('b1'), newProgressionBlock('b2', () => `p${String((n += 1))}`)];
      return doc;
    }
    case 'song': {
      let n = 0;
      const doc = emptyDocument();
      doc.blocks = [{ ...newLyricsBlock('b1', () => `s${String((n += 1))}`, words.verse), showDiagrams: true }];
      return doc;
    }
    case 'empty':
      return emptyDocument();
  }
}
