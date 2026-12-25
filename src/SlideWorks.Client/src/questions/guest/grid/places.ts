import { PAD_MAX, type PadPoint } from '../pad/padPoint';
import type { QuestionDraft } from '../questionAnswerSession';

// A grid's draft holds x and y of each idea (C2). Both are set and cleared together, so an idea is placed or it isn't.
export function placeOf(draft: QuestionDraft, idea: number): PadPoint | null {
  const x = draft[2 * idea] ?? null;
  const y = draft[2 * idea + 1] ?? null;
  return x === null || y === null ? null : { x, y };
}

// The draft of `ideas` ideas with one of them put at `place`, or taken off.
export const withPlace = (
  draft: QuestionDraft,
  ideas: number,
  idea: number,
  place: PadPoint | null,
): QuestionDraft =>
  Array.from({ length: ideas }, (_, i) => (i === idea ? place : placeOf(draft, i))).flatMap(
    (at) => [at?.x ?? null, at?.y ?? null],
  );

// The next idea after `idea` with no place, going round, or null when every other one has one.
export function nextUnplaced(draft: QuestionDraft, ideas: number, idea: number): number | null {
  for (let step = 1; step < ideas; step++) {
    const i = (idea + step) % ideas;
    if (placeOf(draft, i) === null) return i;
  }
  return null;
}

// A pad's 0 to PAD_MAX as the 0 to 100 that is read out.
export const outOfHundred = (value: number) => Math.round((value / PAD_MAX) * 100);
