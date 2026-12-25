/** Defaults of VexFlow changed once for the whole app: printed pages are black, in the bundled fonts. */
import { Annotation, Metrics, MetricsDefaults } from 'vexflow/bravura';
import { PAGE_FONT } from '../svg';

/**
 * Sizes in VexFlow units, where 10 units are one staff space. VexFlow's defaults
 * (fret numbers 11, lyrics 12) print at about 5 pt on a 6.5 mm staff: too small to read.
 */
export const FRET_FONT_UNITS = 15;
export const LYRIC_FONT_UNITS = 18;
/** Distance between tablature lines; VexFlow's default is 13. Wider lines make room for larger numbers. */
export const TAB_LINE_SPACING_UNITS = 17;
/**
 * VexFlow keeps 0.4 staff spaces on each side of a syllable joined by a hyphen, but draws the hyphen
 * only if 0.5 spaces remain after 0.35: when syllables set the spacing (short notes, larger lyrics)
 * the hyphen silently disappears. The room is widened so that the hyphen always fits.
 */
export const CONNECTOR_PADDING_FACTOR = 1.75;

let done = false;

export function setUpVexFlow(): void {
  if (done) return;
  done = true;
  const defaults = MetricsDefaults as Record<string, Record<string, unknown> | undefined>;
  // Staff and tablature lines are grey by default: a printed page wants them black.
  for (const key of ['Stave', 'TabStave']) {
    const entry = defaults[key];
    if (entry) entry['strokeStyle'] = 'black';
  }
  // The only default text font outside Bravura and Academico is Arial, for technique letters on ties.
  const tabTie = defaults['TabTie'];
  const letter = tabTie?.['techniqueLetter'] as Record<string, unknown> | undefined;
  if (letter) letter['fontFamily'] = PAGE_FONT;
  const set = (path: string[], value: number): void => {
    let entry: Record<string, unknown> | undefined = defaults[path[0] ?? ''];
    for (const key of path.slice(1, -1)) entry = entry?.[key] as Record<string, unknown> | undefined;
    const last = path[path.length - 1];
    if (entry && last !== undefined) entry[last] = value;
  };
  set(['TabNote', 'text', 'fontSize'], FRET_FONT_UNITS);
  set(['Annotation', 'lyric', 'fontSize'], LYRIC_FONT_UNITS);
  const prototype = Annotation.prototype;
  const setPadding: (this: Annotation, px: number) => Annotation = Reflect.get(prototype, 'setConnectorPadding');
  prototype.setConnectorPadding = function (this: Annotation, px: number) {
    return setPadding.call(this, px * CONNECTOR_PADDING_FACTOR);
  };
  Metrics.clear();
}
