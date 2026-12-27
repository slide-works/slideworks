import type { FunctionComponent } from 'react';
import type { LibraryRow } from '../../../api/types';
import type { Moves } from '../useMoves';

export type PinButtonProps = {
  deck: LibraryRow;
  moves: Moves;
  // Waits for the re-read, then focuses that control in the deck's row.
  focusRow(deckId: string, control: 'menu' | 'pin'): void;
};

// The pin button of a row, own or shared. Draws nothing yet.
export const PinButton: FunctionComponent<PinButtonProps> = () => null;
