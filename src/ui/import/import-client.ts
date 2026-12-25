/**
 * Runs a Guitar Pro import in a worker (architecture § 3.9): the window stays responsive, a file that
 * makes alphaTab loop or crash cannot block it, and after 30 s the worker is ended (GPI-4).
 */
import { IMPORT_TIMEOUT_MS, type ImportRequest, type ImportResult, type ImportTexts } from '../../import/issues';

export type ImportOutcome = ImportResult | { ok: false; failure: 'canceled' };

/** The part of a Worker the import uses: replaceable in tests. */
export interface ImportWorker {
  postMessage(message: ImportRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<ImportResult>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
}

export interface ImportJob {
  result: Promise<ImportOutcome>;
  /** Ends the worker: the result is 'canceled' and nothing changes. */
  cancel: () => void;
}

const createWorker = (): ImportWorker =>
  new Worker(new URL('../../import/guitar-pro/worker.ts', import.meta.url), { type: 'module' });

export function startImport(
  bytes: Uint8Array,
  texts: ImportTexts,
  options: { create?: () => ImportWorker; timeoutMs?: number } = {},
): ImportJob {
  const worker = (options.create ?? createWorker)();
  let settle: (outcome: ImportOutcome) => void = () => undefined;
  const result = new Promise<ImportOutcome>((resolve) => {
    settle = resolve;
  });
  let done = false;
  const finish = (outcome: ImportOutcome): void => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    worker.terminate();
    settle(outcome);
  };
  const timer = setTimeout(() => {
    finish({ ok: false, failure: 'timeout' });
  }, options.timeoutMs ?? IMPORT_TIMEOUT_MS);
  worker.onmessage = (event) => {
    finish(event.data);
  };
  // A worker that dies (out of memory on a damaged file, for instance) leaves the window as it was.
  worker.onerror = (event) => {
    event.preventDefault();
    finish({ ok: false, failure: 'damaged', detail: event.message });
  };
  worker.onmessageerror = () => {
    finish({ ok: false, failure: 'internal', detail: 'message error' });
  };
  worker.postMessage({ bytes, texts });
  return {
    result,
    cancel: () => {
      finish({ ok: false, failure: 'canceled' });
    },
  };
}
