/**
 * The layout of whole blocks in another page (architecture § 3.5, measure 4): the layout
 * view lays out the blocks it is asked for and sends their slices back as text, the window turns them
 * into SVG again and puts them in its cache. Only the slices travel: pages are composed in the window.
 */
import type { Block, MusicDocument } from '../core/model/schema';
import type { BlockContext } from './blocks/context';
import { cachedBlockSlices, type EngraveCache } from './engrave';
import { pageFrame } from './page-format';
import { canvasMeasurer, SVG_NS } from './svg';
import type { Slice } from './types';

export interface LayoutRequest {
  id: number;
  /** The document as drawn (chord names already chosen); only `blockIds` are laid out. */
  doc: MusicDocument;
  blockIds: string[];
}

/** A slice without its SVG, which travels as one piece of markup per block. */
export type WireSlice = Omit<Slice, 'svg'>;

export interface WireBlock {
  blockId: string;
  /** The `<g>` of each slice, in order, inside one `<svg>`; absent when the block failed. */
  markup?: string;
  slices: WireSlice[];
}

export interface LayoutResponse {
  id: number;
  blocks: WireBlock[];
}

type DrawnBlock = Exclude<Block, { type: 'pageBreak' }>;

/**
 * Lays out the blocks of a request. A block that fails comes back without markup: the window then lays
 * it out itself, and shows its grey box with the reason in its own language (GEN-7). Every request brings
 * a new copy of the document, so nothing is cached here: the window asks only for what its cache lacks.
 */
export function layOutBlocks(request: LayoutRequest, host: HTMLElement, idPrefix: string): LayoutResponse {
  const { doc } = request;
  const dom = host.ownerDocument;
  const context: BlockContext = { dom, frame: pageFrame(doc.page), measure: canvasMeasurer(dom), shapes: doc.shapes };
  const wanted = new Set(request.blockIds);
  const blocks: WireBlock[] = [];
  for (const block of doc.blocks) {
    if (block.type === 'pageBreak' || !wanted.has(block.id)) continue;
    const failed = { yes: false };
    const slices = cachedBlockSlices(doc, block, context, {
      host,
      describeError: () => {
        failed.yes = true;
        return '';
      },
    });
    blocks.push(failed.yes ? { blockId: block.id, slices: [] } : toWire(block.id, slices, idPrefix));
  }
  return { id: request.id, blocks };
}

const withoutSvg = (s: Slice): WireSlice => ({
  blockId: s.blockId,
  heightMm: s.heightMm,
  gapBeforeMm: s.gapBeforeMm,
  keepWithNext: s.keepWithNext,
  ...(s.breakAfter && { breakAfter: s.breakAfter }),
  ...(s.column !== undefined && { column: s.column }),
  hits: s.hits,
});

/**
 * VexFlow numbers its ids per page: the view's would repeat the window's, so they get the view's own prefix.
 * Nothing refers to them; they only have to stay unique.
 */
function toWire(blockId: string, slices: Slice[], idPrefix: string): WireBlock {
  for (const s of slices) for (const element of s.svg.querySelectorAll('[id]')) element.id = idPrefix + element.id;
  const markup = `<svg xmlns="${SVG_NS}">${slices.map((s) => s.svg.outerHTML).join('')}</svg>`;
  return { blockId, markup, slices: slices.map(withoutSvg) };
}

/** The slices of a block as SVG of `dom` again; undefined when the block failed or the markup is wrong. */
export function fromWire(block: WireBlock, dom: Document): Slice[] | undefined {
  if (block.markup === undefined) return undefined;
  const root = new DOMParser().parseFromString(block.markup, 'image/svg+xml').documentElement;
  const groups = [...root.children];
  if (root.namespaceURI !== SVG_NS || groups.length !== block.slices.length) return undefined;
  const slices: Slice[] = [];
  for (const [index, wire] of block.slices.entries()) {
    const group = groups[index];
    if (!(group instanceof SVGGElement)) return undefined;
    slices.push({ ...wire, svg: dom.importNode(group, true) });
  }
  return slices;
}

/** The blocks a full layout of `doc` would have to lay out: those that are not in the cache. */
export function blocksToLayOut(doc: MusicDocument, cache: EngraveCache): DrawnBlock[] {
  return doc.blocks.filter((b): b is DrawnBlock => b.type !== 'pageBreak' && !cache.get(doc, b));
}
