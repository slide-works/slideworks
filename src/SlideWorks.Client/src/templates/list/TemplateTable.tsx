import { LedgerHead } from '../../pages/decks/LedgerHead';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { TemplateRow } from '../types';
import { TemplateRowView, type RowKind } from './TemplateRowView';

const COLUMNS = [
  { label: 'Template' },
  { label: 'Type', optional: true },
  { label: 'Palette', optional: true },
  { label: 'Sharing' },
  { label: 'Decks', align: 'right' as const },
  { label: 'Status' },
  { label: 'Actions', hidden: true },
];

export type TemplateGroup = { kind: RowKind; label: string; rows: TemplateRow[] };

// The groups under one table head. A group with no rows is left out.
export function TemplateTable({
  groups,
  onShare,
  onArchive,
  onStartFrom,
}: {
  groups: TemplateGroup[];
  onShare(row: TemplateRow): void;
  onArchive(row: TemplateRow): void;
  onStartFrom(row: TemplateRow): void;
}) {
  return (
    // No scroll box: it would cut off a row's menu. The head's outer corners follow the panel's instead.
    <div className="panel [&_thead_th:first-child]:rounded-tl-panel [&_thead_th:last-child]:rounded-tr-panel">
      <table
        aria-label="Templates"
        className="cards w-full border-collapse text-meta list:max-xl:[&_:is(th,td)]:px-2"
      >
        <LedgerHead columns={COLUMNS} />
        {groups
          .filter((group) => group.rows.length > 0)
          .map((group) => (
            <tbody
              key={group.kind}
              aria-label={group.label}
              data-testid={`${TEMPLATES_TEST_IDS.group}-${group.kind}`}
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
                <TemplateRowView
                  key={row.id}
                  row={row}
                  kind={group.kind}
                  onShare={onShare}
                  onArchive={onArchive}
                  onStartFrom={onStartFrom}
                />
              ))}
            </tbody>
          ))}
      </table>
    </div>
  );
}
