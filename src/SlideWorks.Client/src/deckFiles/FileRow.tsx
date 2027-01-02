import { useEffect, useRef } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileSlide, DeckFileView } from './types';
import { useHandOnFocus } from './useHandOnFocus';

type FileRowProps = {
  file: DeckFileView;
  open(): void;
  // Takes the focus: the row Undo brought back.
  focus: boolean;
  // Takes the focus when the row goes with it.
  back(): void;
};

const slidesLabel = (slides: DeckFileSlide[]) => {
  if (slides.length === 0) return 'No slide';
  const numbers = slides.map((slide) => slide.number).join(', ');
  return `${slides.length === 1 ? 'Slide' : 'Slides'} ${numbers}`;
};

export function FileRow({ file, open, focus, back }: FileRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useHandOnFocus(row, back);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  return (
    <li
      ref={row}
      data-testid={IDS.row}
      className="relative flex items-start gap-3 py-2.5 hover:bg-panel-2"
    >
      <span
        aria-hidden="true"
        data-testid={IDS.rowKind}
        className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-panel bg-panel-2 text-[0.625rem] font-bold text-ink-muted"
      >
        {file.kind}
      </span>
      <div className="min-w-0 flex-1 wrap-anywhere">
        {/* Stretched over the row, so a press anywhere on it opens the file. */}
        <button
          ref={button}
          type="button"
          data-testid={IDS.rowOpen}
          className="block text-left font-semibold after:absolute after:inset-0"
          onClick={open}
        >
          <span data-testid={IDS.rowName}>{file.name}</span>
        </button>
        <span data-testid={IDS.rowMeta} className="block text-xs text-ink-muted">
          {slidesLabel(file.slides)} · {file.size}
        </span>
      </div>
    </li>
  );
}
