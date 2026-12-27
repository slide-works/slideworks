import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';
import type { Moves } from '../useMoves';

export type FolderSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  moves: Moves;
  close(): void;
  reload(): Promise<void>;
};

// The folder part of a row's ⋯ popover. Draws nothing yet.
export const FolderSection: FunctionComponent<FolderSectionProps> = () => null;
