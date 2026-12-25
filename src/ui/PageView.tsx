import { type RefObject, useEffect, useRef } from 'react';
import type { EngravedDocument, EngravedPage } from '../engraving/types';
import { useEditor } from './editor/store';
import { useT } from './i18n';
import { ProgressionEditor } from './chords/ProgressionEditor';
import { SongEditor } from './lyrics/SongEditor';
import { TextMarks } from './text/TextMarks';
import { LyricsEditor } from './score/LyricsEditor';
import { Overlay } from './score/Overlay';
import { pointerDouble, pointerDown, pointerLeave, pointerMove, pointerUp, pointInPage } from './score/page-input';
import { PX_PER_MM } from './zoom';

interface PageViewProps {
  engraved: EngravedDocument;
  /** Zoom factor: 1 = real size. */
  factor: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  onCurrentPage: (page: number) => void;
  onWheelZoom: (deltaY: number) => void;
}

/**
 * One printed page: the SVG made by the layout, shown as it will print (DOC-5), with the overlay of the
 * ghost note and the selection on top, which no export sees (EXP-5).
 */
function Page({ page, width, height }: { page: EngravedPage; width: number; height: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const writing = useEditor((s) => s.mode === 'write');
  const { svg, number } = page;
  useEffect(() => {
    const holder = ref.current;
    if (!holder) return;
    holder.replaceChildren(svg);
    return () => {
      svg.remove();
    };
  }, [svg]);
  return (
    <div
      className={writing ? 'page page-writing' : 'page'}
      role="img"
      aria-label={t('page.label', { number })}
      data-testid="page"
      data-page={number}
      style={{ width, height }}
      onPointerMove={(event) => {
        const p = pointInPage(event, event.currentTarget, page);
        pointerMove(page, p.x, p.y);
      }}
      onPointerLeave={pointerLeave}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const p = pointInPage(event, event.currentTarget, page);
        pointerDown(page, p.x, p.y, event.shiftKey);
      }}
      onPointerUp={(event) => {
        if (event.button !== 0) return;
        const p = pointInPage(event, event.currentTarget, page);
        pointerUp(page, p.x, p.y, event.shiftKey);
      }}
      onMouseDown={(event) => {
        // A song's field took the keys on pointer down: the page, which cannot have the focus, keeps it there.
        const active = document.activeElement;
        const own = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
        if (!own && active instanceof HTMLElement && active.closest('.caret-input, .song-chord-field')) {
          event.preventDefault();
        }
      }}
      onDoubleClick={(event) => {
        const p = pointInPage(event, event.currentTarget, page);
        pointerDouble(page, p.x, p.y);
      }}
    >
      <div ref={ref} className="page-svg" />
      <Overlay page={page} />
      <LyricsEditor page={page} />
      <ProgressionEditor page={page} />
      <SongEditor page={page} />
      <TextMarks page={page} />
    </div>
  );
}

export function PageView({ engraved, factor, scrollRef, onCurrentPage, onWheelZoom }: PageViewProps) {
  // The page in the middle of the view is the current one.
  useEffect(() => {
    const view = scrollRef.current;
    if (!view) return;
    const update = (): void => {
      const middle = view.scrollTop + view.clientHeight / 2;
      const pages = [...view.querySelectorAll<HTMLElement>('[data-testid="page"]')];
      const current = pages.findIndex((p) => p.offsetTop + p.offsetHeight + 12 >= middle);
      onCurrentPage(current < 0 ? pages.length : current + 1);
    };
    update();
    view.addEventListener('scroll', update, { passive: true });
    return () => {
      view.removeEventListener('scroll', update);
    };
  }, [scrollRef, engraved, factor, onCurrentPage]);

  // Ctrl + wheel zooms; plain wheel scrolls.
  useEffect(() => {
    const view = scrollRef.current;
    if (!view) return;
    const wheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      onWheelZoom(event.deltaY);
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => {
      view.removeEventListener('wheel', wheel);
    };
  }, [scrollRef, onWheelZoom]);

  return (
    <>
      {engraved.pages.map((page) => (
        <Page
          key={page.number}
          page={page}
          width={page.widthMm * PX_PER_MM * factor}
          height={page.heightMm * PX_PER_MM * factor}
        />
      ))}
    </>
  );
}
