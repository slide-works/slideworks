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

// A list of file rows that keeps the focus on the screen (C10): when the row that had it leaves the list, the focus goes
// to the next row that stays, and `noNextRow` says where otherwise. The box takes onFocus and onBlur.
export function useRowFocus(
  files: { id: string }[],
  noNextRow: (box: HTMLDivElement | null) => void,
) {
  const box = useRef<HTMLDivElement>(null);
  // The file whose row has the focus. React hands on no blur for a row it takes away, so this still names it.
  const focused = useRef<string | null>(null);
  const before = useRef<string[]>([]);

  useLayoutEffect(() => {
    const was = before.current;
    const now = files.map((file) => file.id);
    before.current = now;
    const at = focused.current;
    if (at === null || now.includes(at)) return;
    focused.current = null;
    if (!focusLost()) return;
    const next = was.slice(was.indexOf(at) + 1).find((id) => now.includes(id));
    if (next === undefined) noNextRow(box.current);
    else getOf(box.current, next)?.focus();
  });

  return {
    box,
    focused,
    onFocus: ({ target }: FocusEvent) => {
      focused.current = target.closest<HTMLElement>('[data-file]')?.dataset.file ?? null;
    },
    onBlur: () => {
      focused.current = null;
    },
  };
}
