import { LedgerHead } from '../../pages/decks/LedgerHead';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookRowView } from '../types';
import type { LooksView } from '../../api/types';
import { PlaybookRow, type RowKind } from './PlaybookRow';

const COLUMNS = [
  { label: 'Playbook' },
  { label: 'Purpose' },
  { label: 'Template' },
  { label: 'Inputs', optional: true },
  { label: 'Parts', optional: true },
  { label: 'Sharing' },
  { label: 'Updated' },
  { label: 'Actions', hidden: true },
];

const GROUP_TEST_ID: Record<RowKind, string> = {
  mine: PLAYBOOKS_TEST_IDS.groupMine,
  shared: PLAYBOOKS_TEST_IDS.groupShared,
  public: PLAYBOOKS_TEST_IDS.groupPublic,
};

export type PlaybookGroup = { kind: RowKind; label: string; rows: PlaybookRowView[] };

// The groups under one table head. A group with no rows is left out.
export function PlaybookTable({
  groups,
  looks,
  duplicating,
  onDuplicate,
}: {
  groups: PlaybookGroup[];
  looks: LooksView | null;
  duplicating: boolean;
  onDuplicate(row: PlaybookRowView): void;
}) {
  return (
    <div className="panel overflow-x-auto">
      <table
        aria-label="Playbooks"
        className="cards w-full border-collapse text-meta list:max-lg:[&_:is(th,td)]:px-1.5 lg:max-xl:[&_:is(th,td)]:px-2"
      >
        <LedgerHead columns={COLUMNS} />
        {groups
          .filter((group) => group.rows.length > 0)
          .map((group) => (
            <tbody
              key={group.kind}
              aria-label={group.label}
              data-testid={GROUP_TEST_ID[group.kind]}
            >
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={COLUMNS.length}
                  className="border-b border-edge bg-panel-2/60 px-3 py-1.5 text-left text-[11px] font-semibold tracking-wider text-ink-muted uppercase"
                >
                  {group.label}
                </th>
              </tr>
              {group.rows.map((row) => (
                <PlaybookRow
                  key={row.id}
                  row={row}
                  kind={group.kind}
                  looks={looks}
                  duplicating={duplicating}
                  onDuplicate={onDuplicate}
                />
              ))}
            </tbody>
          ))}
      </table>
    </div>
  );
}
