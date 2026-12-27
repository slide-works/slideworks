import type { Entry } from './arrange';
import type { LibraryRow } from '../../api/types';
import { FamilyRows, type DeckList, type SectionName } from './FamilyRows';

type DeckSectionProps = {
  name: SectionName;
  // A heading that opens and closes the section, or null for a list with no sections.
  title: string | null;
  entries: Entry<LibraryRow>[];
  closed: boolean;
  onToggle(): void;
  list: DeckList;
  spaced: boolean;
  columns: number;
};

// One section of a table of decks.
export function DeckSection({
  name,
  title,
  entries,
  closed,
  onToggle,
  list,
  spaced,
  columns,
}: DeckSectionProps) {
  return (
    <tbody data-section={name}>
      {title !== null && (
        <tr className="border-b border-edge bg-panel-2/60">
          <th scope="rowgroup" colSpan={columns} className="p-0 text-left">
            <button
              type="button"
              data-testid="decks-section"
              className="flex w-full cursor-pointer items-center gap-1.5 px-3 py-2 text-left font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11"
              aria-expanded={!closed}
              onClick={onToggle}
            >
              <span
                aria-hidden
                className={`inline-block text-ink-muted ${closed ? '' : 'rotate-90'}`}
              >
                ▸
              </span>
              <span className="min-w-0 wrap-anywhere">{title}</span>
              <span className="font-mono text-xs font-normal text-ink-muted">{entries.length}</span>
            </button>
          </th>
        </tr>
      )}
      {(title === null || !closed) &&
        entries.map((entry) => (
          <FamilyRows
            key={entry.deck.id}
            entry={entry}
            section={name}
            list={list}
            spaced={spaced}
          />
        ))}
    </tbody>
  );
}
