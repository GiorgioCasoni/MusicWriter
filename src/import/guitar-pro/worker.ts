/// <reference lib="webworker" />
/** The import worker (architecture § 3.9): one file per worker, then the page ends it. */
import type { ImportRequest, ImportResult } from '../issues';
import { importGuitarPro } from './import';

self.onmessage = (event: MessageEvent<ImportRequest>): void => {
  let result: ImportResult;
  try {
    result = importGuitarPro(event.data.bytes, event.data.texts);
  } catch (error) {
    result = { ok: false, failure: 'internal', detail: String(error) };
  }
  self.postMessage(result);
};
