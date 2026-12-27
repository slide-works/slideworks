import { useDebugValue, type RefObject } from 'react';
import type { DecksLibraryView } from '../../../api/types';
import type { Moves } from '../useMoves';

// Dragging a row onto a folder or a deck. Does nothing yet. library is null until it has been read.
export function useDeckDrag(
  ...args: [rootRef: RefObject<HTMLElement | null>, library: DecksLibraryView | null, moves: Moves]
): void {
  // Named in React's developer tools until it does something.
  useDebugValue(args);
}
