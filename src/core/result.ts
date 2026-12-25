/**
 * Why a command could not act. A code plus data, never text: the interface translates it
 * (architecture § 3.4, GEN-1).
 */
export type ReasonCode =
  | 'notFound'
  | 'invalidArguments'
  | 'outsideMeasure'
  | 'tupletBoundary'
  | 'tupletAcrossBarline'
  | 'nestedTuplet'
  | 'unwritableDuration'
  | 'noPlayableString'
  | 'stringOccupied'
  | 'fretOutOfRange'
  | 'noteExists'
  | 'noTieTarget'
  | 'tooManyVoices'
  | 'firstVoice'
  | 'lastMeasure'
  | 'lastPart'
  | 'firstMeasureNeedsTimeAndKey'
  | 'notFretted'
  | 'tabNeedsOneStaff'
  | 'differentParts'
  | 'spanBackwards'
  | 'notesOnDifferentStrings'
  | 'unknownShape'
  | 'notAnchorBoundary'
  | 'chordExists'
  | 'lineBreakInText'
  | 'sectionStartsHere'
  | 'firstSection'
  | 'noChordsSelected'
  | 'measureLengthMismatch'
  | 'staffCountMismatch'
  | 'instrumentKindMismatch'
  | 'unplayableNotes'
  | 'nothingToPaste'
  | 'noPercussionSound'
  | 'graceNeedsNote'
  | 'lastShownPart'
  | 'nothingToTie'
  | 'noNoteOnString'
  | 'progressionChordsLost';

export interface Reason {
  code: ReasonCode;
  /** Values the message needs, e.g. the unplayable notes of a paste. */
  details?: Record<string, unknown>;
}

export type Result<T> = { ok: true; value: T } | { ok: false; reason: Reason };

export const fail = (code: ReasonCode, details?: Record<string, unknown>): Reason =>
  details ? { code, details } : { code };
