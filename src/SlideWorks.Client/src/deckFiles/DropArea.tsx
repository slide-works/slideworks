import { useState, type DragEvent, type ReactNode } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';

type DropAreaProps = {
  // null where files can't be dropped: they are then refused, so the browser doesn't open them in place of the page.
  drop: ((data: DataTransfer) => void) | null;
  // What the drop does, said while files are over it.
  invite: string;
  children: ReactNode;
};

// Text and links dragged over the window are not ours.
const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

// Takes files dropped anywhere on what it holds.
export function DropArea({ drop, invite, children }: DropAreaProps) {
  const [over, setOver] = useState(false);

  const onDrag = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drop ? 'copy' : 'none';
    setOver(drop !== null);
  };

  return (
    <div
      className="relative min-h-full"
      onDragEnter={onDrag}
      onDragOver={onDrag}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setOver(false);
        drop?.(event.dataTransfer);
      }}
    >
      {children}
      {over && (
        <div
          data-testid={IDS.dropArea}
          className="pointer-events-none absolute inset-0 z-20 grid border-2 border-dashed border-accent bg-accent-soft/90"
        >
          {/* Stays in sight when the window is scrolled. */}
          <span className="sticky top-1/2 bottom-1/2 m-4 place-self-center rounded-panel bg-panel px-4 py-3 text-center text-meta font-semibold text-accent-dark shadow-md">
            {invite}
          </span>
        </div>
      )}
    </div>
  );
}
