import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Recovery } from './recovery';

describe('DOC-8: recovery copies', () => {
  let userData = '';
  beforeEach(async () => {
    userData = await mkdtemp(join(tmpdir(), 'mw-recovery-'));
  });
  afterEach(async () => {
    await rm(userData, { recursive: true, force: true });
  });
  const files = async (): Promise<string[]> => readdir(join(userData, 'recovery')).catch(() => []);
  const copy = { name: 'Senza titolo', path: undefined, text: '{}' };

  it('a copy still being written when the window closes does not stay behind', async () => {
    const recovery = new Recovery(userData);
    const session = Recovery.newSession();
    const writing = recovery.write(session, copy);
    const ending = recovery.end(session);
    const late = recovery.write(session, copy);
    await Promise.all([writing, ending, late]);
    expect(await files()).toEqual([]);
  });

  it('after a save the next copy is written again', async () => {
    const recovery = new Recovery(userData);
    const session = Recovery.newSession();
    await Promise.all([recovery.write(session, copy), recovery.clear(session)]);
    expect(await files()).toEqual([]);
    await recovery.write(session, copy);
    expect(await files()).toEqual([`${session}.json`]);
  });
});
