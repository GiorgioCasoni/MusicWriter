/** Bravura (SMuFL) code points used by the palette and the ghost note: they match what is written. */
import type { Duration } from '../../core/model/schema';

export const NOTE_GLYPHS: Record<Duration['base'], string> = {
  1: '',
  2: '',
  4: '',
  8: '',
  16: '',
  32: '',
  64: '',
};

export const HEAD_GLYPHS: Record<Duration['base'], string> = {
  1: '',
  2: '',
  4: '',
  8: '',
  16: '',
  32: '',
  64: '',
};

export const REST_GLYPHS: Record<Duration['base'], string> = {
  1: '',
  2: '',
  4: '',
  8: '',
  16: '',
  32: '',
  64: '',
};

export const DOT_GLYPH = '';

export const ACCIDENTAL_GLYPHS: Record<-2 | -1 | 0 | 1 | 2, string> = {
  [-2]: '',
  [-1]: '',
  0: '',
  1: '',
  2: '',
};

/** Accidentals as text, for labels such as «Fa♯5». */
export const ACCIDENTAL_TEXT: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };

export const MUSIC_FONT_FAMILY = 'Bravura';
