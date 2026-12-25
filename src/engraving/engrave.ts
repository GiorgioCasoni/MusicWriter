/**
 * From the document to printed pages (architecture § 3.5): every block gives slices, the composer
 * places them, and each page becomes one SVG in millimetres. Runs in a browser page: VexFlow and the
 * text measures need the DOM and the loaded fonts.
 */
import type { Block, MusicDocument } from '../core/model/schema';
import { type BlockContext, BLOCK_GAP_MM, slice } from './blocks/context';
import { diagramsSlices } from './blocks/diagrams';
import { headerSlice } from './blocks/header';
import { lyricsSlices } from './blocks/lyrics';
import { progressionSlices } from './blocks/progression';
import { textSlices } from './blocks/text';
import { compose, type ComposerItem, PAGE_BREAK } from './composer/compose';
import { type PageFrame, pageFrame } from './page-format';
import { canvasMeasurer, type MeasureText, round, svgElement, SVG_NS, textElement } from './svg';
import type { EngravedDocument, EngravedPage, Slice } from './types';
import { engraveScore } from './vexflow/score';

export interface EngraveEnvironment {
  /** An element in the DOM, not `display: none`, where VexFlow can measure (it may be off screen). */
  host: HTMLElement;
  /** Text measures; by default a canvas with the page fonts. */
  measure?: MeasureText;
  /** Text shown in place of a block that cannot be drawn: the rest of the document stays usable (GEN-7). */
  describeError: (block: Block, error: unknown) => string;
  /** Called before each block is laid out; what it throws shows as the block's error box (the tests use it). */
  check?: (block: Block) => void;
  /** Slices of blocks that have not changed since the last layout (architecture § 3.5, measure 1). */
  cache?: EngraveCache;
  /**
   * The pages on screen and their document: a page that gets the same slices at the same places is kept
   * as it is, so the browser redraws only the pages a change reached.
   */
  previous?: { doc: MusicDocument; engraved: EngravedDocument };
}

interface CachedBlock {
  page: MusicDocument['page'];
  instruments: MusicDocument['instruments'];
  shapes: MusicDocument['shapes'];
  slices: Slice[];
  /** Made by a partial layout (one system redrawn): good to show, not to keep after the full layout. */
  partial: boolean;
}

/**
 * Slices per block, keyed by the identity of the immutable block: a block that a command did not touch
 * is the same object, and so are the page settings, instruments and shapes it depends on.
 */
export class EngraveCache {
  private readonly entries = new WeakMap<Block, CachedBlock>();
  private readonly headers = new WeakMap<
    MusicDocument['meta'],
    { page: MusicDocument['page']; slice: Slice | undefined }
  >();

  /** The title block, made again only when the meta or the page settings change. */
  header(doc: MusicDocument, make: () => Slice | undefined): Slice | undefined {
    const entry = this.headers.get(doc.meta);
    if (entry?.page === doc.page) return entry.slice;
    const slice = make();
    this.headers.set(doc.meta, { page: doc.page, slice });
    return slice;
  }

  get(doc: MusicDocument, block: Block, allowPartial = false): Slice[] | undefined {
    const entry = this.entries.get(block);
    if (!entry || entry.page !== doc.page || entry.instruments !== doc.instruments || entry.shapes !== doc.shapes) {
      return undefined;
    }
    return entry.partial && !allowPartial ? undefined : entry.slices;
  }

  set(doc: MusicDocument, block: Block, slices: Slice[], partial = false): void {
    this.entries.set(block, { page: doc.page, instruments: doc.instruments, shapes: doc.shapes, slices, partial });
  }
}

export function engraveDocument(doc: MusicDocument, env: EngraveEnvironment): EngravedDocument {
  return assemble(doc, env, (block, context) => cachedBlockSlices(doc, block, context, env));
}

/** The slices of a block from the cache, or laid out now; a block that fails shows a box instead (GEN-7). */
export function cachedBlockSlices(
  doc: MusicDocument,
  block: Exclude<Block, { type: 'pageBreak' }>,
  context: BlockContext,
  env: EngraveEnvironment,
): Slice[] {
  try {
    env.check?.(block);
    const cached = env.cache?.get(doc, block);
    if (cached) return cached;
    const slices = blockSlices(doc, block, context, env);
    env.cache?.set(doc, block, slices);
    return slices;
  } catch (error) {
    // Not kept in the cache: once the cause is gone, the block is drawn again.
    return [errorSlice(block, env.describeError(block, error), context)];
  }
}

/** The slices of every block on pages, with the header and the footers. The first slice starts at the top margin. */
export function assemble(
  doc: MusicDocument,
  env: Pick<EngraveEnvironment, 'host' | 'measure' | 'cache' | 'previous'>,
  slicesOf: (block: Exclude<Block, { type: 'pageBreak' }>, context: BlockContext) => Slice[],
): EngravedDocument {
  const dom = env.host.ownerDocument;
  const frame = pageFrame(doc.page);
  const context: BlockContext = { dom, frame, measure: env.measure ?? canvasMeasurer(dom), shapes: doc.shapes };
  const items: ComposerItem<Slice>[] = [];
  const header = env.cache
    ? env.cache.header(doc, () => headerSlice(doc.meta, context))
    : headerSlice(doc.meta, context);
  if (header) items.push(header);
  for (const block of doc.blocks) {
    if (block.type === 'pageBreak') items.push(PAGE_BREAK);
    else items.push(...slicesOf(block, context));
  }
  const placed = compose(items, frame);
  const previous = env.previous;
  const reusable =
    previous &&
    previous.doc.page === doc.page &&
    previous.doc.meta === doc.meta &&
    previous.engraved.pages.length === placed.length;
  const pages = placed.map((slices, index) => {
    const old = reusable ? previous.engraved.pages[index] : undefined;
    const same =
      old?.slices.length === slices.length &&
      slices.every((s, i) => {
        const o = old.slices[i];
        return o?.slice === s.slice && o.x === s.x && o.y === s.y;
      });
    return same ? old : buildPage(index + 1, placed.length, slices, doc, context);
  });
  return { pages };
}

function blockSlices(
  doc: MusicDocument,
  block: Exclude<Block, { type: 'pageBreak' }>,
  context: BlockContext,
  env: EngraveEnvironment,
): Slice[] {
  switch (block.type) {
    case 'score':
      return engraveScore({ doc, block, frame: context.frame, host: env.host, gapBeforeMm: BLOCK_GAP_MM });
    case 'text':
      return textSlices(block, context);
    case 'diagrams':
      return diagramsSlices(block, context);
    case 'progression':
      return progressionSlices(block, context);
    case 'lyrics':
      return lyricsSlices(block, context);
  }
}

/**
 * The box in place of a block that cannot be drawn (GEN-7): grey, with the first line of the
 * message in bold and the others under it.
 */
function errorSlice(block: Block, message: string, context: BlockContext): Slice {
  const { dom, frame } = context;
  const lines = message.split('\n');
  const size = frame.textSizeMm;
  const height = size * (1.4 * lines.length + 1.2);
  const group = svgElement(dom, 'g', { 'data-error': block.id });
  group.append(
    svgElement(dom, 'rect', {
      x: 0,
      y: 0,
      width: frame.contentWidthMm,
      height,
      rx: 1,
      fill: '#ececec',
      stroke: '#9a9a9a',
      'stroke-width': 0.25,
    }),
  );
  lines.forEach((line, i) => {
    group.append(
      textElement(dom, line, 3, size * (1.6 + 1.4 * i), i === 0 ? { size, weight: 'bold' } : { size: size * 0.9 }),
    );
  });
  return slice(block.id, group, height, BLOCK_GAP_MM);
}

function buildPage(
  number: number,
  total: number,
  placed: { slice: Slice; x: number; y: number }[],
  doc: MusicDocument,
  context: BlockContext,
): EngravedPage {
  const { dom, frame } = context;
  const svg = dom.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('viewBox', `0 0 ${frame.widthMm} ${frame.heightMm}`);
  svg.setAttribute('width', `${frame.widthMm}mm`);
  svg.setAttribute('height', `${frame.heightMm}mm`);
  svg.setAttribute('data-page', String(number));
  for (const { slice: s, x, y } of placed) {
    const holder = svgElement(dom, 'g', { transform: `translate(${round(x)} ${round(y)})` });
    holder.append(s.svg);
    svg.append(holder);
  }
  footer(svg, number, total, doc, frame, dom);
  return { number, widthMm: frame.widthMm, heightMm: frame.heightMm, slices: placed, svg };
}

/** Page number at the foot of every page and copyright at the foot of the first. */
function footer(
  svg: SVGSVGElement,
  number: number,
  total: number,
  doc: MusicDocument,
  frame: PageFrame,
  dom: Document,
): void {
  const size = frame.textSizeMm * 0.85;
  const centre = frame.widthMm / 2;
  const bottom = frame.margins.bottom;
  const copyright = doc.meta.copyright.trim();
  if (number === 1 && copyright) {
    svg.append(
      textElement(dom, copyright, centre, frame.heightMm - bottom + size * 1.3, { size: size * 0.9 }, 'middle'),
    );
  }
  if (frame.showPageNumbers && total > 0) {
    const y = frame.heightMm - Math.max(size, bottom * 0.3);
    const pageNumber = textElement(dom, String(number), centre, y, { size }, 'middle');
    pageNumber.setAttribute('data-role', 'page-number');
    svg.append(pageNumber);
  }
}
