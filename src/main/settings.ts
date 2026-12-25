import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, type Settings, SettingsSchema } from '../shared/settings';

const FILE_NAME = 'settings.json';

/** Reads the preferences; a missing or invalid file gives the defaults (preferences are not user work). */
export async function loadSettings(directory: string): Promise<Settings> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(directory, FILE_NAME), 'utf8'));
    const parsed = SettingsSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    console.warn('Invalid settings file, using defaults:', parsed.error.message);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      console.warn('Cannot read settings, using defaults:', error);
  }
  return { ...DEFAULT_SETTINGS };
}

/** Atomic write: temporary file in the same folder, then rename. */
export async function saveSettings(directory: string, settings: Settings): Promise<void> {
  const target = join(directory, FILE_NAME);
  const temporary = `${target}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(settings, null, 2)}\n`, { encoding: 'utf8', flush: true });
  await rename(temporary, target);
}
