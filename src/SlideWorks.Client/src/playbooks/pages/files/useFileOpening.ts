import { useState } from 'react';
import { pageFailure, readPageFile } from '../api';
import type { PageFileView } from '../types';

export type OpenFile = { file: PageFileView; text: string };

// View and Download. Both read the bytes first, so a file that was taken away meanwhile says so here instead of opening
// the server's error.
export function useFileOpening(owner: string | null) {
  const [open, setOpen] = useState<OpenFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (file: PageFileView): Promise<Blob | null> => {
    setError(null);
    try {
      return await readPageFile(file.id);
    } catch (failure) {
      const { status, message } = pageFailure(failure);
      const gone =
        owner === null ? 'It was removed.' : `${owner} removed it or made the page private.`;
      setError(`Couldn't open ${file.name}. ${status === 404 ? gone : message}`);
      return null;
    }
  };

  const view = async (file: PageFileView) => {
    const blob = await read(file);
    if (blob !== null) setOpen({ file, text: await blob.text() });
  };

  const download = async (file: PageFileView) => {
    const blob = await read(file);
    if (blob === null) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return { open, error, view, download, close: () => setOpen(null) };
}
