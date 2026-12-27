import type { LibraryRow } from '../../api/types';
import type { Entry } from './arrange';
import { hasFamily } from './DecksTable';
import { FamilyRows, type DeckList } from './FamilyRows';
import { LedgerHead } from './LedgerHead';

const COLUMNS = [
  { label: 'Deck' },
  { label: 'Owner' },
  { label: 'Access' },
  { label: 'Slides', align: 'right' as const },
  { label: 'Last change' },
  { label: 'Updated', align: 'right' as const },
  { label: 'Present', hidden: true },
];

// "Shared with you": other presenters' decks that name the signed-in person, with the decks inside them.
export function SharedDecksTable({
  entries,
  list,
}: {
  entries: Entry<LibraryRow>[];
  list: DeckList;
}) {
  const spaced = hasFamily(entries);
  return (
    <section data-testid="shared-with-me" className="grid grid-cols-1 gap-3">
      <h2 id="shared-with-me-heading" className="text-lg font-bold tracking-tight text-ink">
        Shared with you
      </h2>
      <div className="panel overflow-x-auto">
        <table
          aria-labelledby="shared-with-me-heading"
          className="cards w-full border-collapse text-meta md:max-xl:[&_:is(th,td)]:px-2"
        >
          <LedgerHead columns={COLUMNS} />
          <tbody data-section="shared">
            {entries.map((entry) => (
              <FamilyRows
                key={entry.deck.id}
                entry={entry}
                section="shared"
                list={list}
                spaced={spaced}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
