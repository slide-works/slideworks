import { useCallback, useRef, useState } from 'react';
import { HandOnFocus } from './HandOnFocus';
import { SlidePicker } from './SlidePicker';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileSlide } from './types';
import type { DeckFilesSlide } from './useDeckFiles';

type SlideChipsProps = {
  // The slides the file goes with.
  linked: DeckFileSlide[];
  slides: DeckFilesSlide[];
  link(slideId: string): void;
  unlink(slideId: string): void;
};

// One slide at a time, by id, so two editors never undo each other.
export function SlideChips({ linked, slides, link, unlink }: SlideChipsProps) {
  const add = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);

  // A slide taken off by someone else takes its ✕ with it.
  const keep = useCallback(() => add.current?.focus(), []);

  // The button pressed is about to go.
  const done = () => {
    setPicking(false);
    add.current?.focus();
  };

  return (
    <section aria-labelledby="deck-file-slides-title" className="grid grid-cols-1 gap-2">
      <h5 id="deck-file-slides-title" className="font-semibold">
        Slides it goes with
      </h5>
      <ul className="flex flex-wrap items-center gap-1.5">
        {linked.map(({ id, number }) => (
          <li
            key={id}
            data-testid={IDS.slide}
            className="flex max-w-full items-center gap-1 rounded-panel border border-edge-strong pl-2.5"
          >
            <b className="text-accent-dark">{number}</b>
            <span className="max-w-64 min-w-0 truncate">
              {slides.find((slide) => slide.id === id)?.headline}
            </span>
            <HandOnFocus back={keep}>
              <button
                type="button"
                data-testid={IDS.slideRemove}
                aria-label={`Take off slide ${number}`}
                className="min-h-8 min-w-8 shrink-0 cursor-pointer text-ink-muted hover:text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() => {
                  done();
                  unlink(id);
                }}
              >
                ✕
              </button>
            </HandOnFocus>
          </li>
        ))}
        <li>
          <button
            ref={add}
            type="button"
            data-testid={IDS.slideAdd}
            aria-expanded={picking}
            className="btn-ghost"
            onClick={() => setPicking(true)}
          >
            + Slide
          </button>
        </li>
      </ul>
      {picking && (
        <SlidePicker
          slides={slides.filter((slide) => !linked.some((other) => other.id === slide.id))}
          pick={(slideId) => {
            done();
            link(slideId);
          }}
          close={(escaped) => (escaped ? done() : setPicking(false))}
        />
      )}
    </section>
  );
}
