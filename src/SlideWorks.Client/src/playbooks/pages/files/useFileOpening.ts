import { useRef, useState } from 'react';
import { pageFailure, readPageFile } from '../api';
import type { PageFileView } from '../types';

export type OpenFile = { file: PageFileView; text: string };

// View and Download. Both read the bytes first, so a file that was taken away meanwhile says so here instead of opening
// the server's error. The last choice wins: a slower answer for an earlier one opens nothing and says nothing.
export function useFileOpening(owner: string | null) {
  const [open, setOpen] = useState<OpenFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const begin = () => {
    setError(null);
    latest.current += 1;
    return latest.current;
  };

  const read = async (file: PageFileView, turn: number): Promise<Blob | null> => {
    try {
      return await readPageFile(file.id);
    } catch (failure) {
      if (turn !== latest.current) return null;
      const { status, message } = pageFailure(failure);
      const gone =
        owner === null ? 'It was removed.' : `${owner} removed it or made the page private.`;
      setError(`Couldn't open ${file.name}. ${status === 404 ? gone : message}`);
      return null;
    }
  };

  const view = async (file: PageFileView) => {
    const turn = begin();
    const blob = await read(file, turn);
    if (blob === null) return;
    const text = await blob.text();
    if (turn === latest.current) setOpen({ file, text });
  };

  const download = async (file: PageFileView) => {
    const blob = await read(file, begin());
    if (blob === null) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  // For when the files on show become another page's.
  const reset = () => {
    begin();
    setOpen(null);
  };

  return { open, error, view, download, close: () => setOpen(null), reset };
}
