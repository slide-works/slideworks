import { useEffect, useRef, useState } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileResult } from './useDeckFiles';
import { useHandOnFocus } from './useHandOnFocus';

type RemovedNoteProps = {
  removed: { id: string; name: string };
  undo(): DeckFileResult;
  // Takes the focus when the note goes with it.
  back(): void;
};

// The removals whose Undo has had the focus: going to a file and back doesn't take it again.
const offered = new WeakSet<object>();

export function RemovedNote({ removed, undo, back }: RemovedNoteProps) {
  const note = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Why the last Undo failed.
  const [failure, setFailure] = useState<string | null>(null);
  useHandOnFocus(note, back);
  // An effect, not a layout effect: it comes after the window has focused its heading.
  useEffect(() => {
    if (offered.has(removed)) return;
    offered.add(removed);
    button.current?.focus();
  }, [removed]);

  const press = async () => {
    setFailure(null);
    const failed = await undo();
    if (failed !== null) setFailure(failed.message);
  };

  return (
    <div
      ref={note}
      data-testid={IDS.removed}
      className="flex flex-wrap items-center gap-3 rounded-panel bg-panel-2 p-3"
    >
      <span id="deck-files-removed-text" className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        {removed.name} was removed.
      </span>
      <button
        ref={button}
        type="button"
        data-testid={IDS.undo}
        aria-describedby="deck-files-removed-text"
        className="btn-ghost"
        onClick={() => void press()}
      >
        Undo
      </button>
      {failure !== null && (
        <p role="alert" className="w-full text-bad">
          {failure}
        </p>
      )}
    </div>
  );
}
