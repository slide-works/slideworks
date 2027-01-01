// The number of the entry holding focus under root, from its row's data-entry-number, or null.
export function focusedEntry(root: HTMLElement | null): number | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || root === null || !root.contains(active)) return null;
  const row = active.closest('[data-entry-number]');
  if (!(row instanceof HTMLElement)) return null;
  const number = Number(row.dataset.entryNumber);
  return Number.isInteger(number) && number > 0 ? number : null;
}
