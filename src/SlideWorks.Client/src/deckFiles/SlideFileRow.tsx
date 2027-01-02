import { useLayoutEffect, useRef, type ComponentProps, type RefObject } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileView } from './types';

type SectionItemProps = ComponentProps<'li'> & {
  // Takes the focus when the item goes with it, as a removed file or a cancelled upload does.
  back: RefObject<HTMLButtonElement | null>;
};

// A line of the slide's files that can leave on its own.
export function SectionItem({ back, ...props }: SectionItemProps) {
  const item = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const element = item.current!;
    return () => {
      if (element.contains(document.activeElement)) back.current?.focus();
    };
  }, [back]);
  return <li ref={item} {...props} />;
}

type SlideFileRowProps = {
  file: DeckFileView;
  open(): void;
  back: SectionItemProps['back'];
};

// One of the slide's files. The name's button covers the row, so a press anywhere on it opens the file.
export function SlideFileRow({ file, open, back }: SlideFileRowProps) {
  return (
    <SectionItem
      back={back}
      data-testid={IDS.sectionRow}
      className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-2.5 rounded-panel py-2 hover:bg-panel-2"
    >
      <span
        aria-hidden
        className="grid size-9 place-items-center overflow-hidden rounded-lg bg-panel-2 text-[10px] font-bold text-ink-muted"
      >
        {file.kind}
      </span>
      <div className="min-w-0 wrap-anywhere">
        <button
          type="button"
          data-testid={IDS.sectionOpen}
          className="cursor-pointer text-left font-semibold after:absolute after:inset-0 after:rounded-panel focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
          onClick={open}
        >
          {file.name}
        </button>
        <span data-testid={IDS.sectionMeta} className="block text-xs text-ink-muted">
          {file.size}
          {file.note !== null && ` · ${file.note}`}
        </span>
      </div>
    </SectionItem>
  );
}
