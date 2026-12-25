/**
 * What VexFlow does not draw from the description alone (engine § 5.3): modifiers added to each new note
 * (`prepareNote`) and ink placed after each layout (`place`).
 */
import {
  Annotation,
  AnnotationVerticalJustify,
  Articulation,
  Bend,
  type CompositionMark,
  type EasyScoreComposition,
  GraceNoteGroup,
  ModifierPosition,
  type Note,
  Ornament,
  type RenderContext,
  StemmableNote,
  Stroke,
  TabNote,
  Tremolo,
  Vibrato,
} from 'vexflow/bravura';
import type { ChordShape, MusicEvent } from '../../core/model/schema';
import { drawFretboard } from '../diagrams/fretboard';
import { drawKeyboard } from '../diagrams/keyboard';
import { STRING_SPACING_MM, type Drawing } from '../diagrams/primitives';
import { MUSIC_FONT, PAGE_FONT } from '../svg';
import { drawPrimitives } from './diagram-context';
import { type EventInfo, type ExtraMark, type ScoreSpec, TAB_SUFFIX } from './spec';

/** VexFlow units per staff space. */
export const UNITS_PER_SPACE = 10;

const ARTICULATIONS: Record<NonNullable<MusicEvent['articulations']>[number], string> = {
  staccato: 'a.',
  staccatissimo: 'av',
  tenuto: 'a-',
  accent: 'a>',
  marcato: 'a^',
  fermata: 'a@a',
  upBow: 'a|',
  downBow: 'am',
};

/** SMuFL dynamics letters (U+E520…). */
const DYNAMIC_LETTERS: Record<string, string> = {
  p: '',
  m: '',
  f: '',
  r: '',
  s: '',
  z: '',
};
export const dynamicGlyphs = (dynamic: string): string =>
  Array.from({ length: dynamic.length }, (_, i) => DYNAMIC_LETTERS[dynamic.charAt(i)] ?? dynamic.charAt(i)).join('');

/** Text of a bend: quarter tones as "1/2", "full", "1½"… */
export function bendText(quarterTones: number): string {
  if (quarterTones === 4) return 'full';
  const whole = Math.floor(quarterTones / 4);
  const rest = quarterTones % 4;
  const fraction = rest === 0 ? '' : rest === 2 ? '½' : rest === 1 ? '¼' : '¾';
  return whole === 0 ? (rest === 2 ? '1/2' : rest === 1 ? '1/4' : '3/4') : `${whole}${fraction}`;
}

/** Metronome note glyphs (SMuFL U+ECA2…): whole, half, quarter, eighth, sixteenth. */
const METRONOME: Record<number, string> = { 1: '', 2: '', 4: '', 8: '', 16: '' };
const AUGMENTATION_DOT = '';

function stemUp(note: StemmableNote): boolean {
  try {
    return note.getStemDirection() === 1;
  } catch {
    return true;
  }
}

/** Builds the hook that decorates every note VexFlow creates. */
export function prepareNoteHook(score: ScoreSpec) {
  return (source: unknown, note: StemmableNote): void => {
    const id = (source as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') return;
    const info = score.events.get(id);
    if (!info) return;
    const tab = id.endsWith(TAB_SUFFIX);
    const staffShown = score.events.has(id.slice(0, -TAB_SUFFIX.length)) || !tab;
    const { event } = info;
    const expressionsHere = !tab || !staffShown;
    if (expressionsHere) addExpressions(event, info, note);
    if (event.type !== 'notes') return;
    if (!tab) addStaffMarks(event, info, note);
    if (tab || !hasTab(score, id)) addGuitarMarks(info, note, tab);
  };
}

const hasTab = (score: ScoreSpec, id: string): boolean => score.events.has(id + TAB_SUFFIX);

function addExpressions(event: MusicEvent, info: EventInfo, note: StemmableNote): void {
  const below = info.activeVoices > 1 && info.voiceIndex % 2 === 1;
  if (event.dynamic) {
    const annotation = new Annotation(dynamicGlyphs(event.dynamic));
    annotation.setFont(MUSIC_FONT, 22);
    annotation.setVerticalJustification(
      below || info.activeVoices === 1 ? AnnotationVerticalJustify.BOTTOM : AnnotationVerticalJustify.BOTTOM,
    );
    note.addModifier(annotation, 0);
  }
  if (event.text) {
    const annotation = new Annotation(event.text.value);
    annotation.setFont(PAGE_FONT, 10, 'normal', 'italic');
    annotation.setVerticalJustification(
      event.text.placement === 'above' ? AnnotationVerticalJustify.TOP : AnnotationVerticalJustify.BOTTOM,
    );
    note.addModifier(annotation, 0);
  }
}

function addStaffMarks(event: MusicEvent, info: EventInfo, note: StemmableNote): void {
  const up = info.activeVoices > 1 ? info.voiceIndex % 2 === 0 : stemUp(note);
  for (const articulation of event.articulations ?? []) {
    const mark = new Articulation(ARTICULATIONS[articulation]);
    const position =
      articulation === 'fermata' ? ModifierPosition.ABOVE : up ? ModifierPosition.BELOW : ModifierPosition.ABOVE;
    mark.setPosition(position);
    note.addModifier(mark, 0);
  }
  switch (event.ornament) {
    case 'trill':
      note.addModifier(new Ornament('tr'), 0);
      break;
    case 'mordent':
      note.addModifier(new Ornament('mordent'), 0);
      break;
    case 'turn':
      note.addModifier(new Ornament('turn'), 0);
      break;
    case 'tremolo1':
    case 'tremolo2':
    case 'tremolo3':
      note.addModifier(new Tremolo(Number(event.ornament.slice(-1))), 0);
      break;
    case undefined:
      break;
  }
  if (event.strum) {
    const type =
      event.strum === 'down'
        ? Stroke.Type.BRUSH_DOWN
        : event.strum === 'up'
          ? Stroke.Type.BRUSH_UP
          : Stroke.Type.ARPEGGIO_DIRECTIONLESS;
    note.addModifier(new Stroke(type), 0);
  }
}

/** Bends and vibrato go on the tablature when there is one, otherwise on the staff. */
function addGuitarMarks(info: EventInfo, note: StemmableNote, tab: boolean): void {
  info.notes.forEach((n, index) => {
    if (n.vibrato) note.addModifier(new Vibrato(), index);
    // TAB-8: an artificial harmonic is told apart from a natural one by its usual label.
    if (n.harmonic === 'artificial') {
      const label = new Annotation('A.H.');
      label.setFont(PAGE_FONT, 8);
      label.setVerticalJustification(AnnotationVerticalJustify.TOP);
      note.addModifier(label, index);
    }
    if (n.bend && tab && note instanceof TabNote) {
      const text = bendText(n.bend.quarterTones);
      const phrase =
        n.bend.kind === 'bend'
          ? [{ type: Bend.UP, text }]
          : n.bend.kind === 'bendRelease'
            ? [
                { type: Bend.UP, text },
                { type: Bend.DOWN, text: '' },
              ]
            : [{ type: Bend.PREBEND, text }];
      note.addModifier(new Bend(phrase), index);
    }
  });
}

/** Height of the diagram drawn above a chord symbol, in millimetres. */
export function chordDiagram(shape: ChordShape): Drawing {
  return shape.kind === 'fretted'
    ? drawFretboard(shape, {
        spacing: STRING_SPACING_MM.small,
        orientation: 'vertical',
        showFingers: false,
        showName: false,
      })
    : drawKeyboard(shape, { spacing: STRING_SPACING_MM.small, showName: false });
}

export interface PlaceContext {
  score: ScoreSpec;
  shapes: readonly ChordShape[];
  /** Millimetres to VexFlow units. */
  unitsPerMm: number;
  /** Receives the composition of the last layout. */
  capture: (composition: EasyScoreComposition) => void;
}

/** Builds the hook called after every layout: draws the extra marks at their final place. */
export function placeHook(context: PlaceContext) {
  return (composition: EasyScoreComposition, addMark: (mark: CompositionMark) => void): void => {
    context.capture(composition);
    const diagramTops = new Map<string, number>();
    for (const extra of context.score.extras) {
      const mark = placeExtra(extra, composition, context, diagramTops);
      if (mark) addMark(mark);
    }
  };
}

const safeNote = (composition: EasyScoreComposition, id: string): Note | undefined => {
  try {
    return composition.getNote(id);
  } catch {
    return undefined;
  }
};

function fretBox(note: Note): { x: number; y: number; w: number; h: number } {
  if (note instanceof TabNote) {
    const ink = note.getFretInk()[0];
    if (ink) return { x: ink.getX(), y: ink.getY(), w: ink.getW(), h: ink.getH() };
  }
  const x = note.getAbsoluteX();
  const y = note.getYs()[0] ?? 0;
  return { x, y: y - 5, w: 10, h: 10 };
}

/** Top of the chord symbols VexFlow placed on a note (they are annotations in the text lane). */
function labelTop(note: Note): number | undefined {
  const tops = note
    .getModifiers()
    .filter((m): m is Annotation => m instanceof Annotation)
    .map((m) => m.getBoundingBox().getY());
  return tops.length > 0 ? Math.min(...tops) : undefined;
}

function placeExtra(
  extra: ExtraMark,
  composition: EasyScoreComposition,
  context: PlaceContext,
  diagramTops: Map<string, number>,
): CompositionMark | undefined {
  switch (extra.kind) {
    case 'hiddenTuplet': {
      // Placement runs before drawing: transparent ink keeps the lengths and shows nothing.
      safeNote(composition, extra.note)
        ?.getTuplet()
        ?.setStyle({ fillStyle: 'transparent', strokeStyle: 'transparent' });
      return undefined;
    }
    case 'graceSpacing': {
      // VexFlow places grace notes before their note at modLeftPx + modRightPx of the tick
      // context, though only modLeftPx is reserved there: lyrics and ornaments, on the right,
      // pushed them over the barline. The spacing gives the right side back.
      const note = safeNote(composition, extra.note);
      const right = note?.getTickContext().getMetrics().modRightPx ?? 0;
      for (const modifier of note?.getModifiers() ?? []) {
        if (!(modifier instanceof GraceNoteGroup) || shiftedGraces.has(modifier)) continue;
        shiftedGraces.add(modifier);
        modifier.setSpacingFromNextModifier(modifier.getSpacingFromNextModifier() + right);
      }
      return undefined;
    }
    case 'hammerPull': {
      const from = safeNote(composition, extra.from);
      const to = safeNote(composition, extra.to);
      if (!from || !to) return undefined;
      const a = fretBox(from);
      const b = fretBox(to);
      const stave = from.getStave();
      const top = stave ? stave.getYForLine(0) : Math.min(a.y, b.y);
      const x = (a.x + a.w / 2 + b.x + b.w / 2) / 2;
      const y = Math.min(top, a.y, b.y) - 9;
      return {
        source: from,
        bounds: { x: x - 4, y: y - 8, w: 8, h: 9 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setFont(PAGE_FONT, 9, 'normal');
          const width = ctx.measureText(extra.letter).width;
          ctx.fillText(extra.letter, x - width / 2, y);
          ctx.restore();
        },
      };
    }
    case 'slide': {
      const from = safeNote(composition, extra.from);
      const to = safeNote(composition, extra.to);
      if (!from || !to) return undefined;
      const a = fretBox(from);
      const b = fretBox(to);
      const fromFret = context.score.events.get(extra.from)?.notes[0]?.fret ?? 0;
      const toFret = context.score.events.get(extra.to)?.notes[0]?.fret ?? 0;
      const rising = toFret >= fromFret;
      const x1 = a.x + a.w + 2;
      const x2 = b.x - 2;
      const middle = (a.y + a.h / 2 + b.y + b.h / 2) / 2;
      const y1 = middle + (rising ? 3 : -3);
      const y2 = middle + (rising ? -3 : 3);
      return {
        source: from,
        bounds: { x: x1, y: Math.min(y1, y2), w: Math.max(1, x2 - x1), h: 6 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setLineWidth(1);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
        },
      };
    }
    case 'palmMute':
    case 'letRing': {
      const from = safeNote(composition, extra.from);
      const to = safeNote(composition, extra.to);
      if (!from || !to) return undefined;
      const stave = from.getStave();
      if (!stave) return undefined;
      const a = fretBox(from);
      const b = fretBox(to);
      const label = extra.kind === 'palmMute' ? 'P.M.' : 'let ring';
      const sameSystem = to.getStave()?.getY() === stave.getY();
      const x1 = a.x;
      const x2 = sameSystem ? b.x + b.w : stave.getX() + stave.getWidth();
      // Below the lowest line, where nothing else is written on a tablature.
      const lines = context.score.events.get(extra.from)?.stave.lines ?? 6;
      // With the rhythm drawn under the numbers (TAB-9) the line goes below the stems and flags.
      const stemmed = [from, to].some((n) => n instanceof TabNote && n.hasStem() && n.getStemDirection() < 0);
      const y = stave.getYForLine(lines - 1) + (stemmed ? 5.6 : 2.2) * UNITS_PER_SPACE;
      return {
        source: from,
        bounds: { x: x1, y: y - 8, w: Math.max(10, x2 - x1), h: 10 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setFont(PAGE_FONT, 8, 'normal', 'italic');
          ctx.fillText(label, x1, y);
          const width = ctx.measureText(label).width;
          if (x2 > x1 + width + 4) {
            ctx.setLineWidth(0.8);
            ctx.setLineDash([3, 2]);
            ctx.beginPath();
            ctx.moveTo(x1 + width + 2, y - 3);
            ctx.lineTo(x2, y - 3);
            ctx.lineTo(x2, y - 7);
            ctx.stroke();
          }
          ctx.restore();
        },
      };
    }
    case 'chordDiagram': {
      const note = safeNote(composition, extra.note);
      const shape = context.shapes.find((s) => s.id === extra.shapeId);
      const stave = note?.getStave();
      if (!note || !shape || !stave) return undefined;
      const drawing = chordDiagram(shape);
      const scale = context.unitsPerMm;
      const width = drawing.width * scale;
      const height = drawing.height * scale;
      const x = note.getAbsoluteX() - width / 2 + 3;
      // Just above the chord symbol. VexFlow settles the text lanes after this hook, so the symbol is
      // looked up again when drawing; the bounds use an estimate of where it will be.
      const fallback = stave.getYForLine(0) - DIAGRAM_CLEARANCE_SPACES * UNITS_PER_SPACE;
      const top = (): number => (labelTop(note) ?? fallback) - 0.3 * UNITS_PER_SPACE - height;
      diagramTops.set(extra.note, fallback - height);
      return {
        source: note,
        bounds: { x, y: fallback - height, w: width, h: height },
        draw: (ctx: RenderContext) => {
          const y = top();
          diagramTops.set(extra.note, y);
          drawPrimitives(ctx, drawing.primitives, x, y, scale);
        },
      };
    }
    case 'tempo': {
      const note = safeNote(composition, extra.note);
      const stave = note?.getStave();
      if (!note || !stave) return undefined;
      const x =
        stave.getNoteStartX() > 0 ? Math.min(note.getAbsoluteX() - 8, stave.getNoteStartX()) : note.getAbsoluteX();
      // Above everything that starts the measure on the top staff: chord symbols and diagrams,
      // read when drawing because the text lanes settle after this hook.
      const info = context.score.events.get(extra.note);
      const baseline = (): number => {
        const tops = [stave.getYForLine(0) - 1.5 * UNITS_PER_SPACE];
        for (const voice of info ? (composition.notes[info.measureIndex]?.[0] ?? []) : []) {
          for (const tickable of voice) {
            const id: unknown = tickable.getAttribute('id');
            const top = typeof id === 'string' ? diagramTops.get(id) : undefined;
            if (top !== undefined) tops.push(top);
            const label = tickable instanceof StemmableNote ? labelTop(tickable) : undefined;
            if (label !== undefined) tops.push(label);
          }
        }
        return Math.min(...tops) - 1.3 * UNITS_PER_SPACE;
      };
      const estimate = stave.getYForLine(0) - 2.5 * UNITS_PER_SPACE;
      const { tempo } = extra;
      const { metronome } = tempo;
      const text = tempo.text ? (metronome ? `${tempo.text} ` : tempo.text) : '';
      const glyph = metronome
        ? (METRONOME[metronome.beat.base] ?? METRONOME[4] ?? '') +
          (metronome.beat.dots > 0 ? ` ${AUGMENTATION_DOT}` : '')
        : '';
      return {
        source: note,
        bounds: { x, y: estimate - 12, w: 120, h: 14 },
        draw: (ctx: RenderContext) => {
          const y = baseline();
          ctx.save();
          ctx.setFont(PAGE_FONT, 11, 'bold');
          ctx.fillText(text, x, y);
          if (metronome) {
            let cursor = x + ctx.measureText(text).width;
            ctx.setFont(MUSIC_FONT, 24, 'normal');
            ctx.fillText(glyph, cursor, y);
            cursor += ctx.measureText(glyph).width + 2;
            ctx.setFont(PAGE_FONT, 11, 'normal');
            ctx.fillText(`= ${String(metronome.bpm)}`, cursor, y);
          }
          ctx.restore();
        },
      };
    }
    case 'navigationSigns': {
      const note = safeNote(composition, extra.note);
      const stave = note?.getStave();
      if (!note || !stave) return undefined;
      // Over the barline that opens the measure, above the top line.
      const x = Math.max(stave.getX(), Math.min(note.getAbsoluteX() - 14, stave.getNoteStartX() - 4));
      const y = stave.getYForLine(0) - (extra.overVolta ? 5.6 : 1.2) * UNITS_PER_SPACE;
      const glyphs = extra.signs.map((s) => NAVIGATION_GLYPHS[s]).join(' ');
      // A tempo mark of the same measure goes above the sign.
      const top = y - 26;
      diagramTops.set(extra.note, Math.min(diagramTops.get(extra.note) ?? top, top));
      return {
        source: note,
        bounds: { x, y: y - 26, w: 26 * extra.signs.length, h: 28 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setFont(MUSIC_FONT, 30, 'normal');
          ctx.fillText(glyphs, x, y);
          ctx.restore();
        },
      };
    }
    case 'navigationJumps': {
      const note = safeNote(composition, extra.note);
      const stave = note?.getStave();
      if (!note || !stave) return undefined;
      const right = stave.getX() + stave.getWidth();
      const y = stave.getYForLine(0) - (extra.raised ? 2.4 : 0.9) * UNITS_PER_SPACE;
      const width = extra.text.length * 6.5;
      return {
        source: note,
        bounds: { x: right - width, y: y - 11, w: width, h: 13 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setFont(PAGE_FONT, 11, 'normal', 'italic');
          ctx.fillText(extra.text, right - ctx.measureText(extra.text).width - 1, y);
          ctx.restore();
        },
      };
    }
    case 'repeatCount': {
      const note = safeNote(composition, extra.note);
      const stave = note?.getStave();
      if (!note || !stave) return undefined;
      const text = `×${String(extra.times)}`;
      const right = stave.getX() + stave.getWidth();
      const y = stave.getYForLine(0) - 0.6 * UNITS_PER_SPACE;
      return {
        source: note,
        bounds: { x: right - 16, y: y - 10, w: 16, h: 11 },
        draw: (ctx: RenderContext) => {
          ctx.save();
          ctx.setFont(PAGE_FONT, 10, 'normal');
          ctx.fillText(text, right - ctx.measureText(text).width - 1, y);
          ctx.restore();
        },
      };
    }
  }
}

/** Grace groups already moved: placement may run again on the same composition. */
const shiftedGraces = new WeakSet<GraceNoteGroup>();

/** SMuFL segno and coda, drawn with Bravura. */
const NAVIGATION_GLYPHS = { segno: '\uE047', coda: '\uE048' } as const;

/** Distance between the top line and the bottom of a diagram above the staff, in staff spaces. */
export const DIAGRAM_CLEARANCE_SPACES = 4.5;
