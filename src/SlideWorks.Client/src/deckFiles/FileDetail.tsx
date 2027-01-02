import type { BeforeClose } from './DeckFilesDialog';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { useDeckFile } from './useDeckFile';

export type FileDetailProps = {
  fileId: string;
  // Registers what runs before the file is left, by Esc, Close or ‹ Files; returns its removal.
  guardClose(check: BeforeClose): () => void;
};

// The Files window's face for one file.
// TODO: a stub. The file's name, audience, slides, note and versions replace it, with the same test ids.
export function FileDetail({ fileId }: FileDetailProps) {
  const { detail, error } = useDeckFile(fileId);
  return (
    <div data-testid={IDS.detail} className="text-meta wrap-anywhere">
      {error && <p data-testid={IDS.error}>{error}</p>}
      {detail && <p data-testid={IDS.name}>{detail.file.name}</p>}
    </div>
  );
}
