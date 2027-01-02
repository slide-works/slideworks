import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { PresenterFile } from '../types';
import { filesAhead } from './filesAhead';
import { useHandOut, type HandOutSlotProps } from './useHandOut';

// What the two places for hand-outs share (C9), over useHandOut: the files ahead, each press's result said once with
// the file's name, and the focus kept when a button or row goes. Call it from a part that stays mounted while nothing
// is ahead.
//
// The place that draws it puts `said` in a status line that is always in the page, and `root` and `focusHandlers` on
// the element around the rows. Each row has data-file={file.id} and tabIndex={-1}. `fallback` gives the element that
// takes the focus when no row is left; it must be one that can take it.
export function useHandOutPlace(
  { deckId, files, slide, sessionLive, canPress }: HandOutSlotProps,
  fallback: () => HTMLElement | null | undefined,
) {
  const { busy, messages, handOut, asHandedOut } = useHandOut(deckId, slide);
  const marked = asHandedOut(files);
  const [said, setSaid] = useState('');
  // The files pressed and not yet answered, as they were: one may leave the deck before its answer.
  const [waiting, setWaiting] = useState<readonly PresenterFile[]>([]);

  // What was said of the slide before goes with it.
  const [saidOn, setSaidOn] = useState(slide);
  if (saidOn !== slide) {
    setSaidOn(slide);
    setSaid('');
  }

  const answered = waiting.filter((file) => !busy.has(file.id));
  if (answered.length > 0) {
    setWaiting(waiting.filter((file) => busy.has(file.id)));
    const results = answered.flatMap((file) => {
      const now = marked.find((other) => other.id === file.id);
      // Handed out wins over a lost answer: a later read can show that the press arrived.
      if (now?.handedOut || asHandedOut([file])[0].handedOut)
        return [`${file.name} is on the audience's phones.`];
      const why = messages.get(file.id);
      return why === undefined ? [] : [`${file.name}: ${why}`];
    });
    setSaid(results.join(' '));
  }

  const press = (file: PresenterFile, event: MouseEvent<HTMLButtonElement>) => {
    // The second click of a double click may land on a button that has moved up under the pointer.
    if (event.detail > 1 || !sessionLive || !canPress || busy.has(file.id)) return;
    // Safari doesn't focus a clicked button, and the focus goes on to the row from here.
    event.currentTarget.focus({ preventScroll: true });
    setSaid('');
    setWaiting((before) => [...before.filter((other) => other.id !== file.id), file]);
    handOut(file.id);
  };

  const { root, focusHandlers } = useKeptFocus(fallback);

  return {
    ahead: filesAhead(marked, slide),
    busy,
    messages,
    said,
    press,
    root,
    focusHandlers,
  };
}

// For a Hand out button's onKeyDown: a held Enter presses once, and doesn't send again after each refusal.
export function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}

// A button or a row can go while it has the focus: the file is handed out, removed or left behind. The focus then goes
// to the file's row, else to another row, else to the fallback, and never drops to the page.
function useKeptFocus(fallback: () => HTMLElement | null | undefined) {
  const root = useRef<HTMLElement>(null);
  // The file whose row has the focus. React sends no blur for an element it removes, so this outlives the row.
  const held = useRef<string | null>(null);
  useLayoutEffect(() => {
    const file = held.current;
    const active = document.activeElement;
    if (file === null || (active !== null && active !== document.body)) return;
    held.current = null;
    const to =
      root.current?.querySelector<HTMLElement>(`[data-file="${file}"]`) ??
      root.current?.querySelector<HTMLElement>('[data-file]') ??
      fallback();
    to?.focus();
  });
  return {
    root,
    focusHandlers: {
      onFocus: (event: { target: Element }) => {
        held.current = event.target.closest<HTMLElement>('[data-file]')?.dataset.file ?? null;
      },
      onBlur: (event: { target: Element }) => {
        // A window that loses the focus blurs the element and leaves it the active one: it still has it.
        if (document.activeElement !== event.target) held.current = null;
      },
    },
  };
}
