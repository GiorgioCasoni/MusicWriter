import { randomUUID } from 'node:crypto';
import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addPersonalShape, type PersonalShape, readPersonalLibrary, ShapeDraftSchema } from '../core/chords/personal';

const FILE_NAME = 'chords.json';

/**
 * The user's own chord positions (CHD-7). They are user work: a file that cannot be read whole is
 * copied aside before it is written again, never overwritten.
 */
export class PersonalChords {
  private shapes: PersonalShape[] = [];
  private damaged = false;
  private loaded = false;

  constructor(private readonly directory: string) {}

  private get path(): string {
    return join(this.directory, FILE_NAME);
  }

  async list(): Promise<PersonalShape[]> {
    if (this.loaded) return this.shapes;
    try {
      const result = readPersonalLibrary(JSON.parse(await readFile(this.path, 'utf8')));
      this.shapes = result.shapes;
      this.damaged = result.damaged;
      if (result.damaged) console.warn('Some personal chord positions could not be read.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn('Cannot read the personal chord positions:', error);
        this.damaged = true;
      }
    }
    this.loaded = true;
    return this.shapes;
  }

  async add(raw: unknown): Promise<PersonalShape[]> {
    const shape = ShapeDraftSchema.parse(raw);
    const list = await this.list();
    await this.write(addPersonalShape(list, { id: randomUUID(), shape }));
    return this.shapes;
  }

  async remove(id: unknown): Promise<PersonalShape[]> {
    if (typeof id !== 'string') throw new Error('Invalid personal shape id');
    const list = await this.list();
    await this.write(list.filter((entry) => entry.id !== id));
    return this.shapes;
  }

  private async write(shapes: PersonalShape[]): Promise<void> {
    if (this.damaged) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      await copyFile(this.path, join(this.directory, `chords-unreadable-${stamp}.json`)).catch(() => undefined);
      this.damaged = false;
    }
    const temporary = `${this.path}.${String(process.pid)}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ version: 1, shapes }, null, 2)}\n`, {
      encoding: 'utf8',
      flush: true,
    });
    await rename(temporary, this.path);
    this.shapes = shapes;
  }
}
