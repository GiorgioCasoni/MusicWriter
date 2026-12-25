import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportRequest, ImportResult } from '../../import/issues';
import { type ImportWorker, startImport } from './import-client';

class FakeWorker implements ImportWorker {
  onmessage: ((event: MessageEvent<ImportResult>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  sent: ImportRequest[] = [];
  terminated = false;
  postMessage(message: ImportRequest): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(result: ImportResult): void {
    this.onmessage?.({ data: result } as MessageEvent<ImportResult>);
  }
}

const texts = { untitledTrack: 'Track {{n}}' };

describe('GPI-4: the import worker cannot block the window', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('GPI-4: a worker that never answers is ended after 30 s', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const job = startImport(new Uint8Array([1, 2]), texts, { create: () => worker });
    expect(worker.sent).toEqual([{ bytes: new Uint8Array([1, 2]), texts }]);
    vi.advanceTimersByTime(29_999);
    expect(worker.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    await expect(job.result).resolves.toEqual({ ok: false, failure: 'timeout' });
    expect(worker.terminated).toBe(true);
  });

  it('GPI-4: a worker that crashes gives a failure', async () => {
    const worker = new FakeWorker();
    const job = startImport(new Uint8Array(), texts, { create: () => worker });
    worker.onerror?.({ message: 'out of memory', preventDefault: () => undefined } as ErrorEvent);
    await expect(job.result).resolves.toEqual({ ok: false, failure: 'damaged', detail: 'out of memory' });
    expect(worker.terminated).toBe(true);
  });

  it('GPI-4: Cancel ends the worker, and a late answer is ignored', async () => {
    const worker = new FakeWorker();
    const job = startImport(new Uint8Array(), texts, { create: () => worker });
    job.cancel();
    worker.answer({ ok: false, failure: 'damaged' });
    await expect(job.result).resolves.toEqual({ ok: false, failure: 'canceled' });
    expect(worker.terminated).toBe(true);
  });

  it('GPI-1: the answer of the worker is the result, and the worker ends', async () => {
    const worker = new FakeWorker();
    const job = startImport(new Uint8Array(), texts, { create: () => worker });
    worker.answer({ ok: false, failure: 'notGuitarPro' });
    await expect(job.result).resolves.toEqual({ ok: false, failure: 'notGuitarPro' });
    expect(worker.terminated).toBe(true);
  });
});
