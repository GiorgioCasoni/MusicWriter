import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseDocument, serializeDocument } from '../core/file/document-file';
import type { NewPart } from '../core/model/new-document';
import { createStartingDocument, type StartingPoint } from '../core/model/starting-points';
import { StartDialog, StartScreen } from './document/StartScreen';
import type { MusicDocument } from '../core/model/schema';
import type { EngravedDocument } from '../engraving/types';
import { type MenuCommand, type OpenResult, type RecoveryEntry, TEXT_EDITS, type TextEdit } from '../shared/ipc';
import { RecoveryDialog } from './document/RecoveryDialog';
import { ImportProgress, ImportReport, type ImportReportData, reportText } from './import/ImportDialogs';
import { startImport } from './import/import-client';
import { recoveryRestored, recoverySaved, startRecovery } from './document/recovery';
import {
  copySelection,
  cutSelection,
  deleteMeasures,
  deleteSelection,
  insertMeasure,
  paste,
  selectAll,
  spanOnSelection,
} from './editor/actions';
import { handleKey, isTextField } from './editor/keyboard';
import { LayoutScheduler } from './editor/layout';
import { LayoutClient } from './editor/layout-client';
import { editorStore, isDirty, type Notice, useEditor } from './editor/store';
import { ExportDialog } from './ExportDialog';
import { AboutDialog, QuickGuide } from './help/HelpDialogs';
import { APP_NAME } from '../shared/app';
import { useT } from './i18n';
import { PageView } from './PageView';
import { BlockList } from './panels/BlockList';
import { deleteFocusedItem, startChord } from './chords/actions';
import { setShownLayout } from './lyrics/geometry';
import { SongToolbar } from './lyrics/SongPanels';
import { CaretInput } from './text-input/CaretInput';
import { textMenuCommand } from './text/editing';
import { duplicateCurrentBlock } from './blocks/block-actions';
import { removeSelectedChords, songMenuCommand } from './lyrics/song-actions';
import { ChordDialog } from './chords/ChordDialog';
import { useNoteNames } from './note-names';
import { InstrumentDialog } from './panels/InstrumentDialog';
import { Properties } from './panels/Properties';
import { pointerStore } from './score/pointer';
import { ScoreToolbar, startLyrics } from './score/Toolbar';
import { installTestHook } from './test-hook';
import { copyAsImage, printPages } from './export';
import { cropFrameOf, cropTargetOf } from './export-selection';
import { CROP_MARGIN_MM, cropBoxes } from '../export/crop';
import { checkBlock, failOnPurpose } from './blocks/failing';
import { ErrorBoundary } from './ErrorBoundary';
import { type Viewport, wheelZoom, type Zoom, zoomFactor, zoomIn, zoomOut } from './zoom';
import { ZoomControl } from './ZoomControl';
import { PlaybackToolbar } from './playback/PlaybackToolbar';
import { playPause, stop as stopPlayback, toggleAudition, toggleCountIn, toggleMetronome } from './playback/playback';

/** The hidden element VexFlow measures text in; there is one window, so one host. */
let engraveHost: HTMLDivElement | null = null;
/** The layout view of this window, made on the first full layout after a change. */
const layoutView = new LayoutClient(() => window.api.connectLayout());

const setMessage = (text: string | undefined): void => {
  editorStore.getState().setNotice(text ? { text } : null);
};

const stem = (fileName: string): string => fileName.replace(/\.(mwr|gp[345x]?)$/i, '');

/** Window of interface § 2.1: the pages, edited in place, between the blocks and the properties. */
/** Below this width the properties panel starts closed (interface § 2.1). */
const NARROW_WINDOW_PX = 1280;

/** The reason in a block's error box: the error's own message, kept short. */
function reasonOf(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).split('\n')[0]?.trim() || '?';
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

export function App() {
  const t = useT();
  const scrollRef = useRef<HTMLDivElement>(null);
  const doc = useEditor((s) => s.doc);
  const name = useEditor((s) => s.name);
  const notice = useEditor((s) => s.notice);
  const mode = useEditor((s) => s.mode);
  const cursorString = useEditor((s) => s.tabCursor?.string);
  const dirty = useEditor(isDirty);
  const [engraved, setEngraved] = useState<EngravedDocument>();
  const [zoom, setZoom] = useState<Zoom>({ kind: 'fitWidth' });
  const [viewport, setViewport] = useState<Viewport>({ width: 800, height: 600 });
  const [currentPage, setCurrentPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [focusedPart, setFocusedPart] = useState<string | null>(null);
  const noteNames = useNoteNames();
  const chordDialog = useEditor((s) => s.chordDialog);
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [startDialog, setStartDialog] = useState(false);
  // GPI-1, GPI-3: the import running, and the report of the last one in this window.
  const [importing, setImporting] = useState<{ name: string; cancel: () => void } | null>(null);
  // The menu still works above the progress dialog: one import at a time, and no other file meanwhile.
  const importBusy = useRef(false);
  const [importReport, setImportReport] = useState<ImportReportData | null>(null);
  const [help, setHelp] = useState<'guide' | 'about' | null>(null);
  const [showReport, setShowReport] = useState(false);
  // Both panels can be closed from View (interface § 2.1); in a narrow window the right one starts closed.
  const [panels, setPanels] = useState(() => ({ document: true, properties: window.outerWidth >= NARROW_WINDOW_PX }));

  const scheduler = useMemo(
    () =>
      new LayoutScheduler(
        () => {
          const host = engraveHost;
          return host
            ? {
                host,
                check: checkBlock,
                describeError: (block, error) =>
                  t('engrave.blockFailed', { type: t(`blocks.${block.type}`), reason: reasonOf(error) }),
              }
            : undefined;
        },
        (report) => {
          setEngraved(report.engraved);
          setShownLayout(report.engraved);
          if (report.doc === editorStore.getState().doc) pointerStore.setState({ confirmed: null });
        },
        () => noteNames,
        layoutView,
      ),
    [t, noteNames],
  );
  useEffect(
    () => () => {
      scheduler.dispose();
    },
    [scheduler],
  );

  // Every new version of the document is laid out again; a new document at once and in full.
  useEffect(() => {
    let previous = editorStore.getState().doc;
    if (previous) scheduler.now(previous);
    return editorStore.subscribe((state) => {
      if (state.doc === previous) return;
      const before = previous;
      previous = state.doc;
      if (!state.doc) {
        scheduler.clear();
        setEngraved(undefined);
        return;
      }
      if (!before || before.id !== state.doc.id || state.history.done.length + state.history.undone.length === 0) {
        scheduler.now(state.doc);
      } else scheduler.changed(state.doc);
    });
  }, [scheduler]);

  // DOC-9: the main process asks before closing a window with unsaved changes.
  useEffect(() => {
    void window.api.setDocumentEdited(dirty);
  }, [dirty]);

  // DOC-11: with several windows open, each one is named after its document.
  const documentName = useEditor((s) => (s.doc ? s.name || s.doc.meta.title || t('document.untitled') : null));
  useEffect(() => {
    document.title = documentName ? `${documentName} – ${APP_NAME}` : APP_NAME;
  }, [documentName]);

  const noticeText = (value: Notice | null): string | undefined => {
    if (!value) return undefined;
    if ('reason' in value) return t(`reason.${value.reason.code}` as 'reason.notFound', { ...value.reason.details });
    if ('text' in value) return value.text;
    return t(value.key as 'notice.internal', value.values ?? {});
  };

  const load = useCallback((loaded: MusicDocument, fileName: string, hasFile: boolean): void => {
    setFocusedPart(null);
    pointerStore.setState({ ghost: null, confirmed: null, area: null });
    editorStore.getState().load(loaded, fileName, hasFile);
  }, []);

  /** Parses and checks the text of a file; a bad file never opens halfway. */
  const openText = useCallback(
    (text: string, fileName: string, hasFile: boolean): boolean => {
      const parsed = parseDocument(text);
      if (!parsed.ok) {
        const code = parsed.failure.code;
        const reason = code === 'invalidSchema' || code === 'brokenRules' ? 'damaged' : code;
        setMessage(`${t('open.failed', { name: fileName })} ${t(`open.${reason}`)}`);
        return false;
      }
      load(parsed.doc, stem(fileName), hasFile);
      return true;
    },
    [load, t],
  );

  /**
   * GPI-1…4: a Guitar Pro file becomes a new document, without a file of its own; the open document
   * changes only if the import succeeds. The report opens when something was simplified.
   */
  const importGuitarPro = useCallback(
    async (fileName: string, bytes: Uint8Array): Promise<void> => {
      if (importBusy.current) return;
      importBusy.current = true;
      const job = startImport(bytes, { untitledTrack: t('import.untitledTrack') });
      setImporting({ name: fileName, cancel: job.cancel });
      const result = await job.result;
      importBusy.current = false;
      setImporting(null);
      if (!result.ok) {
        if (result.failure === 'canceled') setMessage(t('import.canceled'));
        else {
          if (result.detail) console.error(`Guitar Pro import failed (${result.failure}): ${result.detail}`);
          setMessage(
            `${t('import.failed', { name: fileName })} ${t(`import.failure.${result.failure}`)} ${t('import.unchanged')}`,
          );
        }
        return;
      }
      load(result.doc, stem(fileName), false);
      setImportReport({ name: fileName, issues: result.issues });
      if (result.issues.length > 0) {
        setShowReport(true);
        setMessage(t('import.doneWithReport', { name: fileName }));
      } else setMessage(t('import.done', { name: fileName }));
    },
    [load, t],
  );

  const handleOpen = useCallback(
    (result: OpenResult | null): void => {
      if (!result || result.status === 'canceled' || result.status === 'elsewhere') return;
      if (result.status === 'failed') {
        setMessage(`${t('open.failed', { name: result.name })} ${t(`open.${result.reason}`)}`);
        return;
      }
      if (result.status === 'guitarPro') {
        void importGuitarPro(result.name, result.bytes);
        return;
      }
      openText(result.text, result.name, true);
    },
    [importGuitarPro, openText, t],
  );

  // At start: the document the system passed, then the copies of a session that ended badly (DOC-8).
  useEffect(() => {
    let stop: (() => void) | undefined;
    const life = { gone: false };
    void (async () => {
      handleOpen(await window.api.takeInitialDocument());
      const recovery = await window.api.getRecovery();
      if (life.gone) return;
      setRecoveries(recovery.entries);
      stop = startRecovery(recovery.intervalMs);
    })();
    return () => {
      life.gone = true;
      stop?.();
    };
  }, [handleOpen]);

  const save = useCallback(
    async (as: boolean): Promise<boolean> => {
      const state = editorStore.getState();
      if (!state.doc) return false;
      const result = await window.api.saveDocument({
        text: serializeDocument(state.doc),
        mode: as || !state.hasFile ? 'saveAs' : 'save',
        suggestedName: (state.name || state.doc.meta.title || t('document.untitled')).replace(/[/\\:*?"<>|]/g, '-'),
      });
      if (result.status === 'canceled') return false;
      if (result.status === 'failed') {
        setMessage(t('save.notWritable'));
        return false;
      }
      editorStore.getState().markSaved(stem(result.name));
      recoverySaved();
      setMessage(t('save.saved', { name: result.name }));
      return true;
    },
    [t],
  );

  /** Before the document is replaced: unsaved changes are saved, thrown away or kept (DOC-9). */
  const mayDiscard = useCallback(async (): Promise<boolean> => {
    if (!isDirty(editorStore.getState())) return true;
    const choice = await window.api.confirmDiscard();
    if (choice === 'cancel') return false;
    return choice === 'discard' || (await save(false));
  }, [save]);

  /** DOC-8: the restored document opens with its changes unsaved, and saves where it was. */
  const restore = useCallback(
    async (entry: RecoveryEntry): Promise<void> => {
      if (!(await mayDiscard())) return;
      setRecoveries((list) => list.filter((e) => e.id !== entry.id));
      const result = await window.api.restoreRecovery(entry.id);
      if (result.status === 'gone') return;
      const parsed = parseDocument(result.text);
      if (!parsed.ok) {
        setMessage(t('recovery.damaged'));
        return;
      }
      load(parsed.doc, result.name, result.hasFile);
      editorStore.setState({ saved: undefined });
      recoveryRestored();
      setMessage(t('recovery.restored'));
    },
    [load, mayDiscard, t],
  );

  const discardRecovery = useCallback((entry: RecoveryEntry): void => {
    setRecoveries((list) => list.filter((e) => e.id !== entry.id));
    void window.api.discardRecovery(entry.id);
  }, []);

  /** DOC-10, DOC-11: a recent file or one the system asks to open; with unsaved changes, in a new window. */
  const openPath = useCallback(
    async (path: string): Promise<void> => {
      handleOpen(await window.api.openPath(path));
    },
    [handleOpen],
  );
  useEffect(
    () =>
      window.api.onOpenRequest((path) => {
        void openPath(path);
      }),
    [openPath],
  );

  /** The words a new document writes, in the language of the interface. */
  const startingWords = useCallback(
    () => ({
      guitar: { name: t('instrument.acousticGuitar.name'), shortName: t('instrument.acousticGuitar.short') },
      verse: t('lyrics.labels.verse'),
    }),
    [t],
  );

  const startNew = useCallback(
    (parts: NewPart[] | null): void => {
      setChoosing(false);
      if (parts) load(createStartingDocument('score', startingWords(), parts), '', false);
    },
    [load, startingWords],
  );

  /** DOC-1: a starting point chosen; a score first asks for its instruments. */
  const start = useCallback(
    async (point: StartingPoint): Promise<void> => {
      setStartDialog(false);
      if (!(await mayDiscard())) return;
      if (point === 'score') {
        setChoosing(true);
        return;
      }
      load(createStartingDocument(point, startingWords()), '', false);
      // A song starts with the caret in its first line.
      const block = editorStore.getState().doc?.blocks[0];
      const line = block?.type === 'lyrics' ? block.sections[0]?.lines[0] : undefined;
      if (block && line) {
        const at = { lineId: line.id, at: 0 };
        editorStore.getState().setLyricsCaret({ blockId: block.id, anchor: at, focus: at });
      }
    },
    [load, mayDiscard, startingWords],
  );

  const firstPage = engraved?.pages[0];
  const factor = useMemo(() => (firstPage ? zoomFactor(zoom, viewport, firstPage) : 1), [zoom, viewport, firstPage]);

  const runCommand = useCallback(
    (command: MenuCommand): void => {
      // With the caret in a song, the field of the song takes cut, copy and paste; the rest goes here.
      if (songMenuCommand(command) || textMenuCommand(command)) return;
      if ((TEXT_EDITS as readonly string[]).includes(command) && isTextField(document.activeElement)) {
        void window.api.editText(command as TextEdit);
        return;
      }
      const editor = editorStore.getState();
      switch (command) {
        case 'new':
          if (editor.doc) setStartDialog(true);
          break;
        case 'open':
        case 'importGuitarPro':
          // DOC-11: with unsaved changes the main process opens the file in a new window.
          if (importBusy.current) break;
          void window.api.openDocument(command === 'open' ? 'document' : 'guitarPro').then(handleOpen);
          break;
        case 'quickGuide':
          setHelp('guide');
          break;
        case 'about':
          setHelp('about');
          break;
        case 'importReport':
          if (importReport) setShowReport(true);
          else setMessage(t('import.report.none'));
          break;
        case 'save':
        case 'saveAs':
          void save(command === 'saveAs');
          break;
        case 'saveAndClose':
          void save(false).then((saved) => {
            if (saved) void window.api.closeWindow();
          });
          break;
        case 'export':
          if (scheduler.last) setExporting(true);
          break;
        case 'print': {
          const laid = scheduler.last?.engraved;
          if (laid)
            void printPages(laid).then((result) => {
              if (result.status === 'printed') editor.setNotice({ key: 'export.printed' });
              else if (result.status === 'failed') editor.setNotice({ key: 'export.printFailed' });
            });
          break;
        }
        case 'copyAsImage': {
          const laid = scheduler.last?.engraved;
          const target = cropTargetOf(editor.doc, editor);
          if (!laid || !editor.doc || !target) {
            editor.setNotice({ key: 'export.noSelection' });
            break;
          }
          const boxes = cropBoxes(laid, target, cropFrameOf(editor.doc, laid), CROP_MARGIN_MM.default);
          void copyAsImage(laid, boxes).then((copied) => {
            if (!copied) editor.setNotice({ key: 'export.noSelection' });
            else if (copied.pages > 1) editor.setNotice({ key: 'export.copiedFirst', values: { count: copied.pages } });
            else editor.setNotice({ key: 'export.copied', values: { width: copied.width, height: copied.height } });
          });
          break;
        }
        case 'undo':
          editor.undo();
          break;
        case 'redo':
          editor.redo();
          break;
        case 'cut':
          cutSelection();
          break;
        case 'copy':
          copySelection();
          break;
        case 'paste':
          paste();
          break;
        case 'delete':
          if (!deleteFocusedItem()) deleteSelection();
          break;
        case 'selectAll':
          selectAll();
          break;
        case 'documentProperties':
          editor.chooseDocument(true);
          break;
        case 'duplicateBlock':
          duplicateCurrentBlock();
          break;
        case 'insertMeasure':
          insertMeasure(false);
          break;
        case 'appendMeasure':
          insertMeasure(true);
          break;
        case 'deleteMeasures':
          deleteMeasures();
          break;
        case 'lyrics':
          startLyrics();
          break;
        case 'chord':
          startChord();
          break;
        case 'removeChords':
          removeSelectedChords();
          break;
        case 'slur':
        case 'crescendo':
        case 'diminuendo':
        case 'ottavaUp':
        case 'ottavaDown':
        case 'pedal':
          spanOnSelection(command);
          break;
        case 'zoomIn':
          setZoom({ kind: 'fixed', value: zoomIn(factor) });
          break;
        case 'zoomOut':
          setZoom({ kind: 'fixed', value: zoomOut(factor) });
          break;
        case 'zoomActual':
          setZoom({ kind: 'fixed', value: 1 });
          break;
        case 'zoomFitPage':
          setZoom({ kind: 'fitPage' });
          break;
        case 'togglePanelDocument':
          setPanels((shown) => ({ ...shown, document: !shown.document }));
          break;
        case 'togglePanelProperties':
          setPanels((shown) => ({ ...shown, properties: !shown.properties }));
          break;
        case 'zoomFitWidth':
          setZoom({ kind: 'fitWidth' });
          break;
        case 'playPause':
          playPause();
          break;
        case 'stop':
          stopPlayback();
          break;
        case 'toggleMetronome':
          toggleMetronome();
          break;
        case 'toggleCountIn':
          toggleCountIn();
          break;
        case 'toggleAudition':
          toggleAudition();
          break;
      }
    },
    [factor, handleOpen, importReport, save, scheduler, t],
  );

  useEffect(() => window.api.onMenuCommand(runCommand), [runCommand]);

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      handleKey(event, runCommand);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, [runCommand]);

  // Size of the page area, for the fit zooms.
  useEffect(() => {
    const view = scrollRef.current;
    if (!view) return;
    const observer = new ResizeObserver(() => {
      setViewport({ width: view.clientWidth, height: view.clientHeight });
    });
    observer.observe(view);
    return () => {
      observer.disconnect();
    };
  }, []);

  const onWheelZoom = useCallback(
    (deltaY: number) => {
      setZoom({ kind: 'fixed', value: wheelZoom(factor, deltaY) });
    },
    [factor],
  );

  // Under the end-to-end tests only: a read-only view of the document and of the layout.
  useEffect(() => {
    void window.api.isTestRun().then((testRun) => {
      if (!testRun) return;
      installTestHook({
        engraved: () => scheduler.last?.engraved,
        document: () => editorStore.getState().doc,
        open: (text, fileName) => Promise.resolve(openText(text, fileName, false)),
        lastLayoutMs: () => scheduler.last?.ms ?? 0,
        lastLayoutKind: () => scheduler.last?.kind,
        lastLayoutWhere: () => scheduler.last?.where,
        relayout: () => {
          const current = editorStore.getState().doc;
          if (current) scheduler.now(current);
          return Promise.resolve(scheduler.last?.ms ?? 0);
        },
        whenLaidOut: (full) => scheduler.whenCurrent(full),
        failOnPurpose: (id, fail) => {
          failOnPurpose(id, fail);
          const current = editorStore.getState().doc;
          if (current) scheduler.now(current);
        },
      });
      document.body.dataset['testHook'] = 'true';
    });
  }, [openText, scheduler]);

  const total = engraved?.pages.length ?? 0;
  const status = noticeText(notice);
  return (
    <div
      className={['app', panels.document ? '' : 'no-left', panels.properties ? '' : 'no-right'].join(' ').trim()}
      data-testid="app"
    >
      <header className="toolbar">
        {doc && <PlaybackToolbar />}
        {doc && <ScoreToolbar />}
        {doc && <SongToolbar />}
        <div className="toolbar-spacer" />
        {engraved && <ZoomControl zoom={zoom} factor={factor} onChange={setZoom} />}
      </header>
      {panels.document && (
        <aside className="panel panel-left" aria-labelledby="panel-document" data-testid="panel-document">
          <h2 id="panel-document">{t('panel.document')}</h2>
          <ErrorBoundary
            title={t('panelError.title')}
            detail={t('panelError.detail')}
            retry={t('panelError.retry')}
            testId="panel-error-blocks"
            resetKey={doc}
          >
            <BlockList focusedPart={focusedPart} onFocusPart={setFocusedPart} />
          </ErrorBoundary>
        </aside>
      )}
      <main className="pages" ref={scrollRef} aria-label={t('pages.label')} tabIndex={0}>
        {doc && engraved ? (
          <ErrorBoundary
            title={t('panelError.title')}
            detail={t('panelError.detail')}
            retry={t('panelError.retry')}
            testId="panel-error-pages"
            resetKey={doc}
          >
            <PageView
              engraved={engraved}
              factor={factor}
              scrollRef={scrollRef}
              onCurrentPage={setCurrentPage}
              onWheelZoom={onWheelZoom}
            />
          </ErrorBoundary>
        ) : (
          <StartScreen
            onStart={(point) => void start(point)}
            onOpen={() => {
              runCommand('open');
            }}
            onOpenRecent={(path) => void openPath(path)}
          />
        )}
      </main>
      {panels.properties && (
        <aside className="panel panel-right" aria-labelledby="panel-properties" data-testid="panel-properties">
          <h2 id="panel-properties">{t('panel.properties')}</h2>
          <ErrorBoundary
            title={t('panelError.title')}
            detail={t('panelError.detail')}
            retry={t('panelError.retry')}
            testId="panel-error-properties"
            resetKey={doc}
          >
            <Properties focusedPart={focusedPart} />
          </ErrorBoundary>
        </aside>
      )}
      <footer className="status" data-testid="status">
        {doc ? (
          <>
            <span data-testid="document-name">{name || t('document.untitled')}</span>
            <span data-testid="page-status">{t('status.page', { current: Math.min(currentPage, total), total })}</span>
            <span data-testid="mode-status">{t(mode === 'write' ? 'status.write' : 'status.select')}</span>
            {cursorString !== undefined && (
              <span data-testid="string-status">{t('status.string', { string: cursorString })}</span>
            )}
            <span data-testid="saved-status">{t(dirty ? 'status.modified' : 'status.saved')}</span>
          </>
        ) : (
          <span>{t('status.noDocument')}</span>
        )}
        {status && (
          <span role="alert" className="notice" data-testid="notice">
            {status}
          </span>
        )}
      </footer>
      <div
        className="engrave-host"
        ref={(element) => {
          engraveHost = element;
        }}
        aria-hidden="true"
      />
      {exporting && engraved && (
        <ExportDialog
          engraved={engraved}
          name={name || t('document.untitled')}
          currentPage={Math.min(currentPage, total)}
          onClose={(text) => {
            setExporting(false);
            if (text) setMessage(text);
          }}
        />
      )}
      {choosing && <InstrumentDialog purpose="new" onDone={startNew} />}
      <CaretInput />
      {startDialog && (
        <StartDialog
          onStart={(point) => void start(point)}
          onOpen={() => {
            setStartDialog(false);
            runCommand('open');
          }}
          onOpenRecent={(path) => {
            setStartDialog(false);
            void openPath(path);
          }}
          onCancel={() => {
            setStartDialog(false);
          }}
        />
      )}
      {recoveries[0] && (
        <RecoveryDialog
          key={recoveries[0].id}
          entry={recoveries[0]}
          onRestore={() => {
            const entry = recoveries[0];
            if (entry) void restore(entry);
          }}
          onDiscard={() => {
            const entry = recoveries[0];
            if (entry) discardRecovery(entry);
          }}
        />
      )}
      {chordDialog && <ChordDialog key={JSON.stringify(chordDialog)} target={chordDialog} />}
      {importing && <ImportProgress name={importing.name} onCancel={importing.cancel} />}
      {help === 'guide' && (
        <QuickGuide
          onClose={() => {
            setHelp(null);
          }}
        />
      )}
      {help === 'about' && (
        <AboutDialog
          onClose={() => {
            setHelp(null);
          }}
        />
      )}
      {showReport && importReport && (
        <ImportReport
          report={importReport}
          onCopy={() => {
            void window.api.copyText(reportText(importReport, t)).then(() => {
              setMessage(t('import.report.copied'));
            });
          }}
          onClose={() => {
            setShowReport(false);
          }}
        />
      )}
    </div>
  );
}
