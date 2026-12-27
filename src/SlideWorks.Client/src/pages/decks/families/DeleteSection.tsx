import type { FunctionComponent } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';

export type DeleteSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  close(): void;
  // Opens DeleteHost.
  onDelete(): void;
};

// The delete part of a row's ⋯ popover, its last. The number is of the decks that go to Trash.
export const DeleteSection: FunctionComponent<DeleteSectionProps> = ({
  deck,
  library,
  onDelete,
}) => {
  const decks = 1 + library.decks.filter((row) => row.parentId === deck.id).length;
  const text = decks === 1 ? 'Delete deck' : `Delete ${decks} decks`;

  return (
    <div data-testid="row-delete" className="border-t border-edge pt-2">
      <button
        type="button"
        className="btn-ghost w-full text-bad max-md:min-h-11"
        aria-label={
          decks === 1
            ? `${text} "${deck.title}"`
            : `${text}: "${deck.title}" and the decks inside it`
        }
        onClick={onDelete}
      >
        {text}
      </button>
    </div>
  );
};
