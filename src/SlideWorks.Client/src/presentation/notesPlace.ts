import { useLayoutEffect, useRef } from 'react';

// The speaker's place in the notes: which part (a paragraph, or one item of a list) is at the top of the box that
// scrolls them, and how far into it. It stays there when the box or the text changes size, and is kept per deck for a
// short while so that the other page (the remote or the presenter window), or a reload, starts there too.

export type NotesSlide = { deck: string; slide: string };

// A slide has no id of its own here, so it is told apart by its number, layout and headline.
export function notesSlide(
  view: { id: string; slides: { layout: string; headline: string | null }[] },
  number: number,
): NotesSlide {
  const shown = view.slides[number - 1];
  return { deck: view.id, slide: JSON.stringify([number, shown?.layout, shown?.headline]) };
}

// part null: the very top. left: when the page showing it went away.
type Place = { slide: string; part: number | null; into: number; left?: number };

// An older place is from an earlier talk.
const KEPT_MS = 60_000;

// Milliseconds that carry over a reload. Only ever compared with each other.
const stamp = () => performance.timeOrigin + performance.now();

// The box of a new slide is held until it has been this long without scrolling.
const FLICK_MS = 150;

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
  // The fingers that came down on the box and haven't lifted.
  const fingers = useRef(new Set<number>());
  // A finger stopped the box being put right.
  const owed = useRef(false);
  const lifted = useRef(() => {});
  const shown = useRef<string>(undefined);
  const deck = at?.deck;
  const slide = at?.slide;

  useLayoutEffect(() => {
    const leave = () => {
      if (!kept.current) return;
      const { deck, ...place } = kept.current;
      write(deck, { ...place, left: stamp() });
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || deck === undefined || slide === undefined) return;

    const keep = (place: Place) => {
      kept.current = { ...place, deck };
      write(deck, place);
    };
    let place: Place | null = kept.current?.deck === deck ? kept.current : null;
    if (!place) {
      const stored = read(deck);
      if (stored?.left !== undefined && stamp() - stored.left < KEPT_MS) place = stored;
    }
    if (place?.slide !== slide) place = { slide, part: null, into: 0 };
    keep(place);

    // What the box was last seen as, to tell the person's scrolling from a resize's and from our own.
    const seen = { size: '', top: 0 };
    const restore = (evenUnderAFinger = false) => {
      // Not while the box is hidden.
      if (box.clientHeight === 0 || !kept.current) return;
      owed.current = !evenUnderAFinger && fingers.current.size > 0;
      if (!owed.current) scrollTo(box, kept.current);
      seen.size = sizeOf(box);
      seen.top = box.scrollTop;
    };
    // A flick still running when the slide changes would carry on into the new notes: put the box back until it stops.
    let held: number | undefined;
    const letGo = () => {
      window.clearTimeout(held);
      held = undefined;
    };
    const hold = () => {
      letGo();
      held = window.setTimeout(letGo, FLICK_MS);
    };
    const onScroll = () => {
      if (held !== undefined) {
        restore(true);
        hold();
        return;
      }
      const now = sizeOf(box);
      if (now !== seen.size) {
        seen.size = now;
        return;
      }
      if (box.scrollTop === seen.top) return;
      seen.top = box.scrollTop;
      owed.current = false;
      keep(measure(box, slide));
    };
    const onTouch = (event: TouchEvent) => {
      // A new touch wins.
      letGo();
      // Forget any finger that left the screen without us hearing of it.
      const down = new Set([...event.touches].map((touch) => touch.identifier));
      for (const id of fingers.current) if (!down.has(id)) fingers.current.delete(id);
      // The end is heard on what was touched: a new slide can take that out of the box.
      const target = event.target!;
      for (const { identifier } of event.changedTouches) {
        fingers.current.add(identifier);
        const up = (end: Event) => {
          const gone = [...(end as TouchEvent).changedTouches];
          if (!gone.some((touch) => touch.identifier === identifier)) return;
          target.removeEventListener('touchend', up);
          target.removeEventListener('touchcancel', up);
          if (fingers.current.delete(identifier) && fingers.current.size === 0) lifted.current();
        };
        target.addEventListener('touchend', up, { passive: true });
        target.addEventListener('touchcancel', up, { passive: true });
      }
    };
    lifted.current = () => {
      if (owed.current) restore();
    };

    const changed = shown.current !== undefined && shown.current !== `${deck} ${slide}`;
    shown.current = `${deck} ${slide}`;
    // A flick still running would carry on into the new notes; a box that stops scrolling for a moment drops it.
    restore(changed);
    if (changed) hold();
    const resizes = new ResizeObserver(() => restore());
    resizes.observe(box);
    box.addEventListener('scroll', onScroll, { passive: true });
    box.addEventListener('touchstart', onTouch, { passive: true });
    box.addEventListener('wheel', letGo, { passive: true });
    // A font that arrives late wraps the lines anew without resizing the box.
    let gone = false;
    void document.fonts.ready.then(() => {
      if (!gone) restore();
    });
    return () => {
      gone = true;
      letGo();
      box.removeEventListener('wheel', letGo);
      resizes.disconnect();
      box.removeEventListener('scroll', onScroll);
      box.removeEventListener('touchstart', onTouch);
      lifted.current = () => {};
    };
  }, [deck, slide, notes, size]);

  return ref;
}
