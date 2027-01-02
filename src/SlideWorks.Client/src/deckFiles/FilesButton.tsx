import { PaperclipIcon } from './PaperclipIcon';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { useDeckFilesContext } from './useDeckFiles';

// The deck header's button to the Files window, for a person who can edit the deck.
export function FilesButton() {
  const files = useDeckFilesContext();
  if (files === null) return null;
  const count = files.items.length;
  return (
    <button
      type="button"
      data-testid={IDS.button}
      aria-haspopup="dialog"
      className="btn-ghost inline-flex items-center justify-center gap-1.5"
      onClick={() => files.open()}
    >
      <PaperclipIcon />
      {count === 0 ? 'Files' : `Files · ${count}`}
    </button>
  );
}
