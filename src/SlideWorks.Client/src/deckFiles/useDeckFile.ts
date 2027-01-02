// One file with its versions, read again after each change, each filesChanged and each reconnect (SW-569 C6).
import { useEffect, useState } from 'react';
import { deckFileFailure, getDeckFile } from './api';
import type { DeckFileDetail } from './types';
import { useDeckFilesContext } from './useDeckFiles';

export type DeckFileState = {
  // null until the first answer.
  detail: DeckFileDetail | null;
  // Why the last read failed. A file that is gone takes the window to the list instead.
  error: string | null;
};

export function useDeckFile(fileId: string): DeckFileState {
  const files = useDeckFilesContext();
  if (files === null) throw new Error('useDeckFile needs DeckFilesContext.');
  const { deckId, changes, backToList } = files;
  const [read, setRead] = useState<{ of: string } & DeckFileState>({
    of: fileId,
    detail: null,
    error: null,
  });

  // The latest read wins: an older one's answer is dropped when the next begins.
  useEffect(() => {
    let current = true;
    getDeckFile(deckId, fileId).then(
      (detail) => {
        if (current) setRead({ of: fileId, detail, error: null });
      },
      (error: unknown) => {
        if (!current) return;
        const failure = deckFileFailure(error);
        if (failure.status === 404) backToList(failure.message);
        else {
          setRead((last) => ({
            of: fileId,
            detail: last.of === fileId ? last.detail : null,
            error: failure.message,
          }));
        }
      },
    );
    return () => {
      current = false;
    };
    // backToList is a new function each render; it is the same action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId, fileId, changes]);

  if (read.of !== fileId) return { detail: null, error: null };
  const { detail, error } = read;
  // The page's list has a change's answer before this read does.
  const file = files.items.find((item) => item.id === fileId);
  if (detail === null || file === undefined) return { detail, error };
  return {
    detail: {
      file,
      versions: detail.versions.map((version) => ({
        ...version,
        inUse: version.number === file.version,
      })),
    },
    error,
  };
}
