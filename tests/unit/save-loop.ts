/**
 * Child process of `atomic-save.test.ts`: saves the two given texts in turn on the same file, for ever,
 * with the app's own `writeDocumentFile`, until it is killed. Run by Node with its type stripping.
 */
import { readFile } from 'node:fs/promises';
import { writeDocumentFile } from '../../src/main/document-file.ts';

const [target, first, second] = process.argv.slice(2);
if (!target || !first || !second) throw new Error('usage: save-loop <target> <text A> <text B>');
const texts = [await readFile(first, 'utf8'), await readFile(second, 'utf8')];
process.stdout.write('ready\n');
for (let i = 0; ; i += 1) await writeDocumentFile(target, texts[i % 2] ?? '');
