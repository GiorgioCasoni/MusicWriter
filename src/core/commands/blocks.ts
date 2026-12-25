/**
 * Blocks and document settings. The inner commands of diagrams and progressions are in `chords.ts`,
 * sections and columns of lyrics in `lyrics.ts`.
 */
import { type Block, BlockSchema, DocumentSchema, type MusicDocument } from '../model/schema';
import { createScoreDocument, type NewPart } from '../model/new-document';
import { copyWithNewIds } from './copy';
import { clone, type Command, refuse } from './run';

function blockIndex(doc: MusicDocument, blockId: string): number {
  const index = doc.blocks.findIndex((b) => b.id === blockId);
  return index >= 0 ? index : refuse('notFound');
}

const validIndex = (doc: MusicDocument, index: number, extra = 1): boolean =>
  Number.isInteger(index) && index >= 0 && index < doc.blocks.length + extra;

/** Ids of shapes and instruments a block refers to. */
function externalReferences(block: Block): { shapes: string[]; instruments: string[] } {
  const shapes: string[] = [];
  const instruments: string[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === 'shapeId' && typeof v === 'string') shapes.push(v);
        else if (k === 'instrumentId' && typeof v === 'string') instruments.push(v);
        else visit(v);
      }
    }
  };
  visit(block);
  return { shapes, instruments };
}

/** Adds a block, given whole (the interface builds it from a template); every id inside is made new. */
export const addBlock: Command<{ block: Block; index?: number }> = (doc, args, ctx) => {
  const index = args.index ?? doc.blocks.length;
  if (!validIndex(doc, index)) refuse('invalidArguments');
  if (!BlockSchema.safeParse(args.block).success) refuse('invalidArguments');
  const block = copyWithNewIds(args.block, ctx.ids);
  const refs = externalReferences(block);
  if (refs.shapes.some((id) => !doc.shapes.some((s) => s.id === id))) refuse('unknownShape');
  if (refs.instruments.some((id) => !doc.instruments.some((i) => i.id === id))) refuse('notFound');
  doc.blocks.splice(index, 0, block);
  return undefined;
};

export const moveBlock: Command<{ blockId: string; index: number }> = (doc, args) => {
  const from = blockIndex(doc, args.blockId);
  if (!validIndex(doc, args.index, 0)) refuse('invalidArguments');
  const [block] = doc.blocks.splice(from, 1);
  if (block) doc.blocks.splice(args.index, 0, block);
  return undefined;
};

/** A copy right after the original, with new ids and internal references rewritten (rule 3). */
export const duplicateBlock: Command<{ blockId: string }> = (doc, args, ctx) => {
  const index = blockIndex(doc, args.blockId);
  const block = doc.blocks[index] ?? refuse('notFound');
  doc.blocks.splice(index + 1, 0, copyWithNewIds(block, ctx.ids));
  return undefined;
};

export const removeBlock: Command<{ blockId: string }> = (doc, args) => {
  doc.blocks.splice(blockIndex(doc, args.blockId), 1);
  return undefined;
};

const SETTABLE: Record<Block['type'], readonly string[]> = {
  score: ['showMeasureNumbers', 'showConcertPitch'],
  lyrics: ['columns', 'showDiagrams'],
  diagrams: ['perRow', 'size', 'orientation', 'showFingers'],
  progression: ['measuresPerRow', 'showDiagrams'],
  text: ['style', 'align', 'text'],
  pageBreak: [],
};

/** Simple settings of a block (switches, sizes, the text of a text block). */
export const setBlockProperties: Command<{ blockId: string; properties: Record<string, unknown> }> = (doc, args) => {
  const block = doc.blocks[blockIndex(doc, args.blockId)] ?? refuse('notFound');
  const allowed = SETTABLE[block.type];
  if (Object.keys(args.properties).some((k) => !allowed.includes(k))) refuse('invalidArguments');
  const next = { ...clone(block), ...clone(args.properties) };
  if (!BlockSchema.safeParse(next).success) refuse('invalidArguments');
  Object.assign(block, clone(args.properties));
  return undefined;
};

/** Title, composer and the other header fields. */
export const setMeta: Command<{ meta: Partial<MusicDocument['meta']> }> = (doc, args) => {
  const meta = { ...clone(doc.meta), ...clone(args.meta) };
  if (!DocumentSchema.shape.meta.safeParse(meta).success) refuse('invalidArguments');
  Object.assign(doc.meta, clone(args.meta));
  return undefined;
};

/** Page size, orientation, margins, staff and text size. */
export const setPage: Command<{ page: Partial<MusicDocument['page']> }> = (doc, args) => {
  const page = { ...clone(doc.page), ...clone(args.page) };
  if (!DocumentSchema.shape.page.safeParse(page).success) refuse('invalidArguments');
  doc.page = page;
  return undefined;
};

/**
 * A new score block with its instruments (DOC-2, «+ Blocco»): 4/4, C major and four empty measures, as in
 * a new document. The instruments are added to the document together with the block.
 */
export const addScoreBlock: Command<{ parts: NewPart[]; index?: number }> = (doc, args, ctx) => {
  const index = args.index ?? doc.blocks.length;
  if (!validIndex(doc, index) || args.parts.length === 0) refuse('invalidArguments');
  const made = createScoreDocument(args.parts);
  const block = made.blocks[0] ?? refuse('invalidArguments');
  const renamed = new Map(made.instruments.map((i) => [i.id, ctx.ids.next('i')]));
  for (const instrument of made.instruments)
    doc.instruments.push({ ...instrument, id: renamed.get(instrument.id) ?? instrument.id });
  const copy = copyWithNewIds(block, ctx.ids);
  if (copy.type === 'score')
    for (const part of copy.parts) part.instrumentId = renamed.get(part.instrumentId) ?? part.instrumentId;
  doc.blocks.splice(index, 0, copy);
  return undefined;
};
