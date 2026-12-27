import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';

export type DeleteHostProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  reload(): Promise<void>;
  onCancel(): void;
  onDeleted(): void;
};

// Where a delete is confirmed, at the page's root so that it outlives the popover. Draws nothing yet.
export const DeleteHost: FunctionComponent<DeleteHostProps> = () => null;
