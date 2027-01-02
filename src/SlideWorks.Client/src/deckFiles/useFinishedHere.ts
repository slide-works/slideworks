import { useState } from 'react';
import type { DeckFiles } from './useDeckFiles';

// "X is uploaded." for an upload of this slide's, to be said once: never one that finished before the section was
// drawn, another slide's, or one the Files window is open to say itself. The hook doesn't say which upload finished,
// so it is this slide's that has just gone, or the replaced file of that name, which stays while it is linked here.
export function useFinishedHere(
  { uploads, finished, window: filesWindow }: DeckFiles,
  slideId: string,
) {
  const [seen, setSeen] = useState({ uploads, finished });
  const [said, setSaid] = useState('');

  if (seen.uploads !== uploads || seen.finished !== finished) {
    setSeen({ uploads, finished });
    const here = seen.uploads.filter((upload) => upload.slide === slideId);
    const now = new Set(uploads.map((upload) => upload.key));
    if (seen.finished !== finished) {
      const ours =
        finished !== null &&
        filesWindow === null &&
        here.some(
          (upload) =>
            !now.has(upload.key) || (upload.fileId !== undefined && upload.name === finished.name),
        );
      setSaid(ours ? `${finished.name} is uploaded.` : '');
    } else if (
      // A new one: the same sentence is said again when it finishes.
      uploads.some(
        (upload) => upload.slide === slideId && !here.some((other) => other.key === upload.key),
      )
    ) {
      setSaid('');
    }
  }
  return said;
}
