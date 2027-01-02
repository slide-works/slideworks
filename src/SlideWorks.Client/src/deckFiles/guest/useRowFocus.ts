import { useLayoutEffect, useRef, type FocusEvent } from 'react';
import { GUEST_FILE_TEST_IDS } from './testIds';

// True when the control that had the focus has gone and the browser gave the focus to the page.
export const focusLost = () =>
  document.activeElement === null || document.activeElement === document.body;

// A row's Get inside `box`, by the file's id, which its wrapper names in data-file.
export const getOf = (box: ParentNode | null, fileId: string) =>
  box?.querySelector<HTMLElement>(
    `[data-file="${CSS.escape(fileId)}"] [data-testid="${GUEST_FILE_TEST_IDS.get}"]`,
  ) ?? null;

// A browser blurs the focused control when the guest switches to another app or tab, though the page keeps it as its
// focused element: that is no loss of focus.
export const onlyWindowBlurred = ({ target }: FocusEvent) => target === document.activeElement;

// Safari before 15.4 doesn't know :focus-visible and throws.
const isFocusVisible = (element: Element) => {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
};

// A list of file rows that keeps the focus on the screen (C10): when the row that had it leaves the list, the focus goes
// to the next row that stays, and `noNextRow` says where otherwise, with the focus options to use. The page scrolls to
// the new focus only if the old one showed a focus ring: a tapped Get keeps the focus while the guest scrolls on, and
// must not pull the page back. The box takes onFocus and onBlur.
export function useRowFocus(
  files: { id: string }[],
  noNextRow: (box: HTMLDivElement | null, options: FocusOptions) => void,
) {
  const box = useRef<HTMLDivElement>(null);
  // The file whose row has the focus. React hands on no blur for a row it takes away, so this still names it.
  const focused = useRef<string | null>(null);
  const withKeyboard = useRef(false);
  const before = useRef<string[]>([]);

  useLayoutEffect(() => {
    const was = before.current;
    const now = files.map((file) => file.id);
    before.current = now;
    const at = focused.current;
    if (at === null || now.includes(at)) return;
    focused.current = null;
    if (!focusLost()) return;
    const options = { preventScroll: !withKeyboard.current };
    const next = was.slice(was.indexOf(at) + 1).find((id) => now.includes(id));
    if (next === undefined) noNextRow(box.current, options);
    else getOf(box.current, next)?.focus(options);
  });

  return {
    box,
    focused,
    onFocus: ({ target }: FocusEvent) => {
      withKeyboard.current = isFocusVisible(target);
      focused.current = target.closest<HTMLElement>('[data-file]')?.dataset.file ?? null;
    },
    onBlur: (event: FocusEvent) => {
      if (!onlyWindowBlurred(event)) focused.current = null;
    },
  };
}
