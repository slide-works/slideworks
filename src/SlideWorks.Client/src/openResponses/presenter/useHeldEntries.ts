import type { MouseEvent } from 'react';
import type { ControlEntry, OpenResponseKind } from '../types';
import { useHeldRows, type ShownRow } from './useHeldRows';

// A word as the server tells words apart (ToLowerInvariant): each character lowered on its own, and kept when its lower
// case has another length. Lowering the whole word would turn a final capital sigma into the other small one.
const lowered = (text: string) =>
  [...text]
    .map((character) => {
      const lower = character.toLowerCase();
      return lower.length === character.length ? lower : character;
    })
    .join('');

// What the lists of entries share: the slide's panel and strip, and the quick poll's (QuickEntries). Rows are held while
// the list is in use (useHeldRows). A caller keys the list by the round.
export function useHeldEntries(entries: ControlEntry[], kind: OpenResponseKind) {
  // A word's number is its place in the count, so the row follows the word, whatever its casing; an answer's number is
  // its guest's.
  const keyOf = (entry: ControlEntry) =>
    kind === 'word-cloud' ? lowered(entry.text) : String(entry.number);
  const { rows, listProps, movedUnderFinger } = useHeldRows(entries, keyOf);

  return {
    rows,
    listProps,
    // False for a press that must send nothing: the row's entry has gone while the list was held, it is the second
    // click of a double one, or the row moved under a finger.
    takesPress: (event: MouseEvent, { key, gone }: ShownRow<ControlEntry>) =>
      !gone && event.detail <= 1 && !movedUnderFinger(key),
  };
}
