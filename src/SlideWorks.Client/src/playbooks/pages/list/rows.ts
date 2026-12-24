import type { ItemSource } from '../../../api/types';
import type { PageRowView } from '../types';

// The groups of the list and the picker, in the order they're drawn.
export const PAGE_GROUPS: { source: ItemSource; label: string }[] = [
  { source: 'yours', label: 'Yours' },
  { source: 'shared', label: 'Shared with you' },
  { source: 'public', label: 'Public' },
];

// The rows so far with the next page of results. A page that changed group between the two requests comes twice; the
// newer row is the one kept.
export function appendRows(rows: PageRowView[], next: PageRowView[]): PageRowView[] {
  const again = new Set(next.map((row) => row.id));
  return [...rows.filter((row) => !again.has(row.id)), ...next];
}
