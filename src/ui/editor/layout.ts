/**
 * When the pages are laid out again after a change (architecture § 3.5):
 * 1. unchanged blocks come from a cache keyed by the immutable block;
 * 2. a full layout waits 120 ms and is cancelled by a newer change; meanwhile the confirmed ghost note
 *    stays on the page;
 * 3. a change inside one system lays out that system at once, and the full layout follows when the
 *    user stops for a moment;
 * 4. that full layout lays out the changed blocks in the layout view, off this thread, and composes the
 *    pages here from the cache. Opening a document still lays out here, at once.
 */
import { displayedDocument } from '../../core/chords/display';
import type { MusicDocument } from '../../core/model/schema';
import type { NoteNames } from '../../core/theory/chord-symbols';
import { EngraveCache, type EngraveEnvironment, engraveDocument } from '../../engraving/engrave';
import { engraveChange } from '../../engraving/incremental';
import { blocksToLayOut, fromWire } from '../../engraving/remote';
import type { EngravedDocument } from '../../engraving/types';
import type { RemoteLayout } from './layout-client';

export const DEFERRED_FULL_MS = 120;
export const IDLE_FULL_MS = 900;

export interface LayoutReport {
  engraved: EngravedDocument;
  doc: MusicDocument;
  kind: 'full' | 'partial';
  /** Where the blocks of a full layout were laid out: in the layout view or on this thread. */
  where: 'view' | 'window';
  ms: number;
}

export class LayoutScheduler {
  private readonly cache = new EngraveCache();
  private shown: MusicDocument | undefined;
  private pending: MusicDocument | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private full = true;
  private waiters: { full: boolean; resolve: () => void }[] = [];
  /** The last layout shown, for the export and the tests. */
  last: LayoutReport | undefined;

  constructor(
    private readonly environment: () => Omit<EngraveEnvironment, 'cache'> | undefined,
    private readonly onLayout: (report: LayoutReport) => void,
    /** CHD-11: the pages show chord symbols in these names; the document keeps what was typed. */
    private readonly names: () => NoteNames = () => 'international',
    /** The layout view (measure 4); without it every layout runs here. */
    private readonly remote?: RemoteLayout,
  ) {}

  private drawn(doc: MusicDocument): MusicDocument {
    return displayedDocument(doc, this.names());
  }

  /** Lays out at once and in full: on opening a document, or when the language changes. */
  now(doc: MusicDocument): LayoutReport | undefined {
    this.cancel();
    return this.fullLayout(doc);
  }

  /** A new version of the document from a command, undo or redo. */
  changed(doc: MusicDocument): void {
    this.cancel();
    this.pending = doc;
    const before = this.shown;
    // Let the browser paint the confirmed ghost note before VexFlow takes the thread.
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const env = this.environment();
      if (!env || this.pending !== doc) return;
      const start = performance.now();
      const shown = this.last;
      const previous =
        shown && shown.doc === before ? { previous: { doc: this.drawn(shown.doc), engraved: shown.engraved } } : {};
      const engraved = before
        ? engraveChange(this.drawn(before), this.drawn(doc), { ...env, cache: this.cache, ...previous })
        : undefined;
      if (engraved) {
        this.shown = doc;
        this.full = false;
        this.last = { engraved, doc, kind: 'partial', where: 'window', ms: performance.now() - start };
        this.onLayout(this.last);
        this.settle();
        this.timer = setTimeout(() => {
          this.timer = undefined;
          if (this.pending === doc) void this.fullLayoutAway(doc);
        }, IDLE_FULL_MS);
        return;
      }
      this.timer = setTimeout(() => {
        this.timer = undefined;
        if (this.pending === doc) void this.fullLayoutAway(doc);
      }, DEFERRED_FULL_MS);
    }, 0);
  }

  /** Resolves when the pages show the current document; with `full`, after the full layout. */
  whenCurrent(full = false): Promise<void> {
    if (this.isCurrent(full)) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push({ full, resolve }));
  }

  isCurrent(full = false): boolean {
    return this.pending === undefined ? true : this.shown === this.pending && (!full || this.full);
  }

  /** No document: nothing is shown and nothing is pending. */
  clear(): void {
    this.cancel();
    this.shown = undefined;
    this.pending = undefined;
    this.last = undefined;
    this.settle();
  }

  dispose(): void {
    this.cancel();
  }

  private cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /**
   * The full layout after a change: the blocks the cache lacks go to the layout view, and what comes back
   * fills the cache, so that the full layout here only composes the pages. A newer change in the meantime
   * makes this one useless; a view that fails leaves the work to this thread.
   */
  private async fullLayoutAway(doc: MusicDocument): Promise<void> {
    const env = this.environment();
    const drawn = this.drawn(doc);
    const missing = env && this.remote ? blocksToLayOut(drawn, this.cache) : [];
    if (!env || !this.remote || missing.length === 0) {
      this.fullLayout(doc);
      return;
    }
    const start = performance.now();
    const response = await this.remote.layOut(
      drawn,
      missing.map((b) => b.id),
    );
    const dom = env.host.ownerDocument;
    let received = false;
    for (const wire of response?.blocks ?? []) {
      const block = missing.find((b) => b.id === wire.blockId);
      const slices = block && fromWire(wire, dom);
      if (!block || !slices) continue;
      this.cache.set(drawn, block, slices);
      received = true;
    }
    if (this.pending !== doc || this.timer !== undefined) return;
    this.fullLayout(doc, received ? start : undefined);
  }

  /** `since`: the full layout began in the layout view at that time. */
  private fullLayout(doc: MusicDocument, since?: number): LayoutReport | undefined {
    const env = this.environment();
    if (!env) return undefined;
    const start = performance.now();
    const engraved = engraveDocument(this.drawn(doc), { ...env, cache: this.cache });
    const report: LayoutReport = {
      engraved,
      doc,
      kind: 'full',
      where: since === undefined ? 'window' : 'view',
      ms: performance.now() - (since ?? start),
    };
    this.shown = doc;
    this.pending = doc;
    this.full = true;
    this.last = report;
    this.onLayout(report);
    this.settle();
    return report;
  }

  private settle(): void {
    const waiting = this.waiters;
    this.waiters = [];
    for (const waiter of waiting) {
      if (this.isCurrent(waiter.full)) waiter.resolve();
      else this.waiters.push(waiter);
    }
  }
}
