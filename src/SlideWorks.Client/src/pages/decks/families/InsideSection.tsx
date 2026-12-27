import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';
import type { Moves } from '../useMoves';

export type InsideSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  moves: Moves;
  close(): void;
};

// The "Inside a deck" part of a row's ⋯ popover. Draws nothing yet.
export const InsideSection: FunctionComponent<InsideSectionProps> = () => null;
