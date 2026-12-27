import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';

export type DeleteSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  close(): void;
  // Opens DeleteHost.
  onDelete(): void;
};

// The delete part of a row's ⋯ popover. Draws nothing yet.
export const DeleteSection: FunctionComponent<DeleteSectionProps> = () => null;
