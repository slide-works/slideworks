import { useId, useRef, useState } from 'react';
import { deleteFolder } from '../../../api/deckGroups';
import type { DeckFolderView } from '../../../api/types';
import { MoreMenu } from '../../../components/MoreMenu';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { failureWords } from '../useLibrary';

type FolderActionsProps = {
  folder: DeckFolderView;
  // What the folder's button says.
  count: number;
  onRename(): void;
  onDeleted(): void;
};

const whatStays = (count: number) => {
  if (count === 0) return 'It has no decks in it.';
  return count === 1 ? 'Its 1 deck stays, in No folder.' : `Its ${count} decks stay, in No folder.`;
};

// The open folder's ⋯: Rename, and Delete folder, which asks first.
export function FolderActions({ folder, count, onRename, onDeleted }: FolderActionsProps) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const out = useRef(false);
  const titleId = useId();
  const textId = useId();

  const remove = async () => {
    if (out.current) return;
    out.current = true;
    setDeleting(true);
    setFailure(null);
    try {
      await deleteFolder(folder.id);
      onDeleted();
    } catch (refused) {
      setFailure(failureWords(refused));
    }
    out.current = false;
    setDeleting(false);
  };

  return (
    <>
      <MoreMenu
        testId="folder-actions"
        toggleClassName="max-md:min-h-11 max-md:min-w-11"
        label={`Actions for folder ${folder.name}`}
        items={[
          { label: 'Rename', testId: 'folder-rename', onSelect: onRename },
          {
            label: 'Delete folder',
            testId: 'folder-delete',
            danger: true,
            onSelect: () => {
              setFailure(null);
              setAsking(true);
            },
          },
        ]}
      />
      {asking && (
        <ModalDialog
          labelledBy={titleId}
          describedBy={textId}
          testId="folder-delete-dialog"
          widthClassName="max-w-[420px]"
          onClose={() => setAsking(false)}
        >
          <div className="grid gap-3 p-5 text-left">
            <h2 id={titleId} className="font-head text-base font-bold wrap-anywhere">
              Delete the folder “{folder.name}”?
            </h2>
            <p id={textId} className="text-meta text-ink-muted">
              {whatStays(count)}
            </p>
            {failure !== null && (
              <p role="alert" className="text-meta text-bad">
                {failure}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn-ghost max-md:min-h-11"
                onClick={() => setAsking(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger max-md:min-h-11"
                data-testid="folder-delete-confirm"
                aria-label={`Delete folder ${folder.name}`}
                disabled={deleting}
                onClick={() => void remove()}
              >
                Delete folder
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </>
  );
}
