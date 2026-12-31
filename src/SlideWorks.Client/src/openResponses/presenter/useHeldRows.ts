import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, PointerEvent } from 'react';

// How long a row that moved ignores a finger, and how long after the finger is up the order stays: a tap's click follows
// the lift, so the rows must not move between the two.
const SETTLE_MS = 500;

export type ShownRow<T> = { key: string; item: T; gone: boolean };

// Keeps a list's rows where they are while it is in use: a mouse or pen over it, a finger down on it, or keyboard focus
// inside it. The focus a click or tap leaves on a button doesn't count, or the list would wait for the next click elsewhere.
// Nor does focus a script puts there after one: Safari leaves a tapped button unfocused, and focusing it then looks like
// the keyboard's.
// Rows already shown keep their places and take their newest content, one that is no longer there stays as `gone`, and new
// rows and the new order come in when the list is left. `movedUnderFinger` is true for a press that follows a touch on a
// row that moved or appeared a moment ago: nothing hovers there, so the order could not be held before the finger landed.
export function useHeldRows<T>(items: T[], keyOf: (item: T) => string) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<ShownRow<T>[] | null>(null);
  const uses = useRef({ hover: false, touch: false, focus: false });
  const release = useRef(0);
  const touched = useRef(false);
  // Whether the last input anywhere on the page was a mouse, pen or finger rather than a key.
  const pointed = useRef(false);
  const places = useRef<Map<string, { top: number; movedAt: number }> | null>(null);

  const live = new Map(items.map((item) => [keyOf(item), item]));
  const rows: ShownRow<T>[] =
    held === null
      ? items.map((item) => ({ key: keyOf(item), item, gone: false }))
      : held.map(({ key, item }) => {
          const now = live.get(key);
          return { key, item: now ?? item, gone: now === undefined };
        });

  // Where each row is in the list, which no scroll changes: a page scrolled under the list has not moved its rows.
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return;
    const before = places.current;
    const now = performance.now();
    const start = element.getBoundingClientRect().top - element.scrollTop;
    places.current = new Map(
      [...element.querySelectorAll<HTMLElement>(':scope > [data-row]')].map((row) => {
        const key = row.dataset.row!;
        const top = Math.round(row.getBoundingClientRect().top - start);
        const was = before?.get(key);
        // The rows the list opens with have not moved.
        const movedAt = before === null ? -Infinity : was?.top === top ? was.movedAt : now;
        return [key, { top, movedAt }];
      }),
    );
  });

  useEffect(() => () => window.clearTimeout(release.current), []);

  useEffect(() => {
    const onPointer = () => {
      pointed.current = true;
    };
    // A modifier alone moves no focus: Cmd+Tab only leaves the window and comes back.
    const onKey = (event: KeyboardEvent) => {
      if (!['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) pointed.current = false;
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const mark = (what: keyof typeof uses.current, on: boolean) => {
    uses.current[what] = on;
    const { hover, touch, focus } = uses.current;
    if (!hover && !touch && !focus) setHeld(null);
    // What is on screen now is what is held.
    else setHeld((already) => already ?? rows);
  };
  const hover = (event: PointerEvent, on: boolean) => {
    if (event.pointerType !== 'touch') mark('hover', on);
  };
  const lift = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    window.clearTimeout(release.current);
    release.current = window.setTimeout(() => mark('touch', false), SETTLE_MS);
  };

  return {
    rows,
    listProps: {
      ref: list,
      onPointerEnter: (event: PointerEvent) => hover(event, true),
      onPointerLeave: (event: PointerEvent) => hover(event, false),
      onPointerDown: (event: PointerEvent) => {
        touched.current = event.pointerType === 'touch';
        if (!touched.current) return;
        window.clearTimeout(release.current);
        mark('touch', true);
      },
      onPointerUp: lift,
      onPointerCancel: lift,
      onKeyDown: () => {
        touched.current = false;
      },
      onFocus: (event: FocusEvent) => {
        if (!pointed.current && event.target.matches(':focus-visible')) mark('focus', true);
      },
      onBlur: (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) mark('focus', false);
      },
    },
    movedUnderFinger: (key: string) =>
      touched.current &&
      performance.now() - (places.current?.get(key)?.movedAt ?? -Infinity) < SETTLE_MS,
  };
}
