import type { LibraryRow } from '../../api/types';
import type { Entry } from './arrange';
import { DeckSection } from './DeckSection';
import type { DeckList } from './FamilyRows';
import { LedgerHead } from './LedgerHead';

const COLUMNS = [
  { label: 'Deck' },
  { label: 'Slides', align: 'right' as const },
  { label: 'Last change' },
  { label: 'Sharing' },
  { label: 'Updated', align: 'right' as const },
  { label: 'Present', hidden: true },
];

export type DecksTableSection = {
  name: 'pinned' | 'rest';
  title: string | null;
  entries: Entry<LibraryRow>[];
  closed: boolean;
  onToggle(): void;
};

export const hasFamily = (entries: Entry<LibraryRow>[]) =>
  entries.some((entry) => entry.kind === 'family' && entry.inside.length > 0);

// The presenter's own decks and their pins, as a ledger. A shared deck in it (pinned, or inside one of their own)
// fills the same columns.
export function DecksTable({ sections, list }: { sections: DecksTableSection[]; list: DeckList }) {
  const spaced = sections.some((section) => hasFamily(section.entries));
  return (
    <div className="panel overflow-x-auto">
      <table
        data-testid="decks-table"
        aria-label="Your decks"
        className="cards w-full border-collapse text-meta md:max-xl:[&_:is(th,td)]:px-2"
      >
        <LedgerHead columns={COLUMNS} />
        {sections.map(({ name, ...section }) => (
          <DeckSection
            key={name}
            name={name}
            {...section}
            list={list}
            spaced={spaced}
            columns={COLUMNS.length}
          />
        ))}
      </table>
    </div>
  );
}
