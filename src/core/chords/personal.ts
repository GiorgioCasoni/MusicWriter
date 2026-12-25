/**
 * The user's own chord positions (CHD-7): kept by the main process in `userData/chords.json`, shared by
 * every document, offered before the included ones.
 */
import { z } from 'zod';
import { FrettedShapeSchema, KeyboardShapeSchema } from '../model/schema';

export const ShapeDraftSchema = z.discriminatedUnion('kind', [
  FrettedShapeSchema.omit({ id: true }),
  KeyboardShapeSchema.omit({ id: true }),
]);

export const PersonalShapeSchema = z.strictObject({ id: z.string().min(1).max(64), shape: ShapeDraftSchema });
export type PersonalShape = z.infer<typeof PersonalShapeSchema>;

/** At most this many positions: the file stays small, the dialog stays fast. */
export const MAX_PERSONAL_SHAPES = 2000;

export const PersonalLibraryFileSchema = z.strictObject({
  version: z.literal(1),
  shapes: z.array(z.unknown()).max(MAX_PERSONAL_SHAPES),
});

/** Reads the file: the valid positions, and whether something had to be left out. */
export function readPersonalLibrary(raw: unknown): { shapes: PersonalShape[]; damaged: boolean } {
  const file = PersonalLibraryFileSchema.safeParse(raw);
  if (!file.success) return { shapes: [], damaged: true };
  const shapes = file.data.shapes.flatMap((entry) => {
    const parsed = PersonalShapeSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
  return { shapes, damaged: shapes.length !== file.data.shapes.length };
}

const sameDraft = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Adds a position at the top; an identical one moves to the top instead of being repeated. */
export function addPersonalShape(list: readonly PersonalShape[], shape: PersonalShape): PersonalShape[] {
  const others = list.filter((entry) => !sameDraft(entry.shape, shape.shape));
  return [shape, ...others].slice(0, MAX_PERSONAL_SHAPES);
}
