import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFilesSlide } from './useDeckFiles';

type SlidePickerProps = {
  // The slides the file can still go with.
  slides: DeckFilesSlide[];
  pick(slideId: string): void;
  // escaped: by Esc, so the focus goes back; else the focus has gone elsewhere already.
  close(escaped: boolean): void;
};

// A filter over a listbox: the focus stays in the filter, the arrows move through the slides and Enter takes one. The
// active slide is kept by id, so it stays the same slide when numbers change under an open picker.
export function SlidePicker({ slides, pick, close }: SlidePickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [filter, setFilter] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);

  // A headline can run over two lines, which a field can't type.
  const words = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
  const shown = slides.filter((slide) =>
    words(`${slide.number} ${slide.headline ?? ''}`).includes(words(filter)),
  );
  const found = shown.findIndex((slide) => slide.id === activeId);
  // The first one shown, by id too: a swap of numbers must not move the highlight to another slide.
  if (found === -1 && shown.length > 0) setActiveId(shown[0]!.id);
  const at = found === -1 ? 0 : found;
  const active = shown[at];
  const optionId = (slideId: string) => `${id}-${slideId}`;

  useEffect(() => input.current?.focus(), []);
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active?.id]);

  function onKeyDown(event: KeyboardEvent) {
    const to = {
      ArrowDown: Math.min(at + 1, shown.length - 1),
      ArrowUp: Math.max(at - 1, 0),
      Home: 0,
      End: shown.length - 1,
    }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      setActiveId(shown[to]?.id ?? null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) pick(active.id);
    } else if (event.key === 'Escape') {
      // The picker's own: without preventDefault it would close the Files window.
      event.preventDefault();
      close(true);
    }
  }

  return (
    <div
      data-testid={IDS.slidePicker}
      className="grid grid-cols-1 gap-2 rounded-panel border border-edge-strong p-2"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
    >
      <input
        ref={input}
        data-testid={IDS.slideFilter}
        role="combobox"
        aria-label="Find a slide"
        aria-expanded
        aria-controls={`${id}-list`}
        aria-activedescendant={active ? optionId(active.id) : undefined}
        placeholder="Find a slide"
        className="field w-full"
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value);
          setActiveId(null);
        }}
      />
      <ul
        id={`${id}-list`}
        ref={list}
        role="listbox"
        aria-label="Slides"
        tabIndex={-1}
        className="max-h-60 overflow-y-auto"
      >
        {shown.map((slide) => (
          <li
            key={slide.id}
            id={optionId(slide.id)}
            role="option"
            aria-selected={slide === active}
            data-testid={IDS.slideChoice}
            className="flex min-h-9 cursor-pointer items-center gap-2 rounded-panel px-2 py-1 wrap-anywhere hover:bg-panel-2 aria-selected:bg-accent-soft pointer-coarse:min-h-11"
            onClick={() => pick(slide.id)}
          >
            <b className="shrink-0 text-accent-dark">{slide.number}</b>
            <span className="min-w-0">{slide.headline}</span>
          </li>
        ))}
      </ul>
      {/* Always there, so a screen reader hears it fill. */}
      <p role="status" className="px-2 text-ink-muted empty:sr-only">
        {shown.length === 0 &&
          (slides.length === 0 ? 'Every slide has this file.' : 'No slide matches.')}
      </p>
    </div>
  );
}
