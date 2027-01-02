import { useEffect, useId, useRef } from 'react';
import { SectionItem } from './SlideFileRow';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileView } from './types';

type UseExistingProps = {
  id: string;
  // The deck's files that don't go with this slide.
  others: DeckFileView[];
  // Why there are none to offer. The section's status line says it too.
  nothing: string | null;
  pick(file: DeckFileView): void;
  // To "Use one from this deck".
  back(): void;
};

const goesWith = ({ slides }: DeckFileView) => {
  if (slides.length === 0) return 'No slide';
  const numbers = slides.map((slide) => slide.number).join(', ');
  return `${slides.length === 1 ? 'Slide' : 'Slides'} ${numbers}`;
};

// What "Use one from this deck" offers.
export function UseExisting({ id, others, nothing, pick, back }: UseExistingProps) {
  const box = useRef<HTMLDivElement>(null);
  const title = useId();

  // On opening: to the first file, which also scrolls the list into view.
  useEffect(() => {
    const first = box.current!.querySelector('button');
    if (first) first.focus();
    else box.current!.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <div ref={box} id={id} className="rounded-panel border border-edge-strong p-2">
      {nothing !== null ? (
        <p data-testid={IDS.sectionAllUsed} className="px-2 text-ink-muted">
          {nothing}
        </p>
      ) : (
        <>
          <p id={title} className="sr-only">
            Files in this deck
          </p>
          <ul aria-labelledby={title} className="grid grid-cols-1">
            {others.map((file) => (
              <SectionItem key={file.id} back={back}>
                <button
                  type="button"
                  data-testid={IDS.sectionChoice}
                  className="flex min-h-9 w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-3 rounded-panel px-2 py-1.5 text-left hover:bg-panel-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent pointer-coarse:min-h-11"
                  onClick={() => pick(file)}
                >
                  <span className="min-w-0 wrap-anywhere">{file.name}</span>
                  <span className="text-xs text-ink-muted">{goesWith(file)}</span>
                </button>
              </SectionItem>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
