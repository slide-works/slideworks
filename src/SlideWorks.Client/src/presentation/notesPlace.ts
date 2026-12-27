import { useLayoutEffect, useRef } from 'react';

// The speaker's place in the notes: which part (a paragraph, or one item of a list) is at the top of the box that
// scrolls them, and how far into it. It stays there when the box or the text changes size, and is kept per deck so that
// the other page (the remote or the presenter window) starts there too.

export type NotesSlide = { deck: string; slide: string };

// A slide has no id of its own here, so it is told apart by its number, layout and headline.
export function notesSlide(
  view: { id: string; slides: { layout: string; headline: string | null }[] },
  number: number,
): NotesSlide {
  const shown = view.slides[number - 1];
  return { deck: view.id, slide: JSON.stringify([number, shown?.layout, shown?.headline]) };
}

// part null: the very top.
type Place = { slide: string; part: number | null; into: number };

const keyOf = (deck: string) => `slideworks.notesPlace.${deck}`;

function read(deck: string): Place | null {
  try {
    return JSON.parse(sessionStorage.getItem(keyOf(deck)) ?? 'null') as Place | null;
  } catch {
    return null;
  }
}

function write(deck: string, place: Place) {
  try {
    sessionStorage.setItem(keyOf(deck), JSON.stringify(place));
  } catch {
    // Then it isn't kept.
  }
}

const partsOf = (box: Element) => box.querySelectorAll('p, li');
const edgeOf = (box: Element) => box.getBoundingClientRect().top + box.clientTop;
const sizeOf = (box: Element) => `${box.clientWidth}x${box.clientHeight}`;

function measure(box: Element, slide: string): Place {
  if (box.scrollTop > 0) {
    const edge = edgeOf(box);
    for (const [part, element] of partsOf(box).entries()) {
      const { top, bottom, height } = element.getBoundingClientRect();
      if (bottom > edge + 1) return { slide, part, into: (edge - top) / height };
    }
  }
  return { slide, part: null, into: 0 };
}

function scrollTo(box: Element, { part, into }: Place) {
  const parts = partsOf(box);
  if (part === null || parts.length === 0) {
    box.scrollTop = 0;
    return;
  }
  const last = parts.length - 1;
  const { top, height } = parts[Math.min(part, last)].getBoundingClientRect();
  box.scrollTop += top - edgeOf(box) + (part > last ? 0 : into * height);
}

// The ref goes on the element that scrolls the notes. size is the notes' font size, where it can be changed.
export function useNotesPlace<T extends HTMLElement>(
  at: NotesSlide | undefined,
  notes: string | null | undefined,
  size?: number,
) {
  const ref = useRef<T>(null);
  const kept = useRef<(Place & { deck: string }) | null>(null);
  const touched = useRef(false);
  const deck = at?.deck;
  const slide = at?.slide;

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || deck === undefined || slide === undefined) return;

    const keep = (place: Place) => {
      kept.current = { ...place, deck };
      write(deck, place);
    };
    let place = kept.current?.deck === deck ? kept.current : read(deck);
    if (place?.slide !== slide) place = { slide, part: null, into: 0 };
    keep(place);

    // What the box was last seen as, to tell the person's scrolling from a resize's and from our own.
    const seen = { size: '', top: 0 };
    const restore = () => {
      // Never under a finger, and not while the box is hidden.
      if (touched.current || box.clientHeight === 0 || !kept.current) return;
      scrollTo(box, kept.current);
      seen.size = sizeOf(box);
      seen.top = box.scrollTop;
    };
    const onScroll = () => {
      const now = sizeOf(box);
      if (now !== seen.size) {
        seen.size = now;
        return;
      }
      if (box.scrollTop === seen.top) return;
      seen.top = box.scrollTop;
      keep(measure(box, slide));
    };
    const onTouch = (event: TouchEvent) => {
      touched.current = event.touches.length > 0;
    };

    restore();
    const resizes = new ResizeObserver(restore);
    resizes.observe(box);
    box.addEventListener('scroll', onScroll, { passive: true });
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const type of touches) box.addEventListener(type, onTouch, { passive: true });
    // A font that arrives late wraps the lines anew without resizing the box.
    let gone = false;
    void document.fonts.ready.then(() => {
      if (!gone) restore();
    });
    return () => {
      gone = true;
      resizes.disconnect();
      box.removeEventListener('scroll', onScroll);
      for (const type of touches) box.removeEventListener(type, onTouch);
    };
  }, [deck, slide, notes, size]);

  return ref;
}
