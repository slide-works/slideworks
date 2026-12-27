import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';
import { DeleteDeckDialog } from '../../deck/DeleteDeckDialog';

export type DeleteHostProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  reload(): Promise<void>;
  onCancel(): void;
  onDeleted(): void;
};

// Where a delete is confirmed, at the page's root so that it outlives the popover.
export const DeleteHost: FunctionComponent<DeleteHostProps> = ({
  deck,
  library,
  reload,
  onCancel,
  onDeleted,
}) => (
  <DeleteDeckDialog
    id={deck.id}
    title={deck.title}
    inside={library.decks.filter((row) => row.parentId === deck.id)}
    others={library.sharedWithMe.filter((row) => row.parentId === deck.id).length}
    source={library}
    gone={!library.decks.some((row) => row.id === deck.id)}
    reread={reload}
    onClose={onCancel}
    onDeleted={onDeleted}
  />
);
