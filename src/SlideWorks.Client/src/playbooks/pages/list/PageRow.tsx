import { Link } from 'react-router-dom';
import { SharingPills } from '../../list/SharingPills';
import { sharingText } from '../../list/sharingText';
import { OPTIONAL_CELL, breaksLongWords } from '../../../pages/decks/LedgerHead';
import { filesText } from '../files/fileWords';
import type { ItemSource } from '../../../api/types';
import type { PageRowView } from '../types';
import { PAGES_LIST_TEST_IDS } from './testIds';

export type PageRowKind = ItemSource;

// "1 playbook" or "{n} playbooks".
export const playbooksText = (n: number) => (n === 1 ? '1 playbook' : `${n} playbooks`);

// The second line of Used in: others' use of your page, or your use of someone else's. Null when there is none.
export function usedInSecondLine(row: PageRowView, kind: PageRowKind): string | null {
  if (kind === 'yours') {
    const others = row.usedIn.playbooks - row.usedIn.yours;
    return others > 0 ? `${others} by someone else` : null;
  }
  return row.usedIn.yours > 0 ? `${row.usedIn.yours} of yours` : null;
}

const CELL = 'px-3 py-2 align-middle';
const ACTION = 'tap text-meta font-medium text-accent-dark hover:underline';

// One page of the list. Every string the row shows is the page's own and is drawn as text.
export function PageRow({
  row,
  kind,
  duplicating,
  onDuplicate,
}: {
  row: PageRowView;
  kind: PageRowKind;
  duplicating: boolean;
  onDuplicate(row: PageRowView): void;
}) {
  const href = `/playbooks/pages/${encodeURIComponent(row.id)}`;
  const second = usedInSecondLine(row, kind);
  const own = kind === 'yours';
  return (
    <tr
      data-testid={PAGES_LIST_TEST_IDS.row}
      data-page-id={row.id}
      // No line under the table's last row: the panel's own border is there.
      className="border-b border-edge [tbody:last-child>&:last-child]:border-b-0 hover:bg-ground/50"
    >
      <td className={`${CELL} card-title ${breaksLongWords(row.name, row.shortName, row.owner)}`}>
        <Link
          to={href}
          data-testid={PAGES_LIST_TEST_IDS.rowName}
          className="block font-semibold text-ink no-underline hover:text-accent pointer-coarse:min-h-11 pointer-coarse:content-center"
        >
          {row.name}
        </Link>
        <span
          className={`block font-mono text-[12px] text-ink-muted ${row.shortName.length < 24 ? 'list:whitespace-nowrap' : ''}`}
        >
          {row.shortName}
        </span>
        {!own && row.owner !== null && (
          <span className="block text-[12px] text-ink-muted">by {row.owner}</span>
        )}
      </td>
      <td className={`${CELL} card-line max-w-sm text-ink-muted ${breaksLongWords(row.purpose)}`}>
        {row.purpose}
      </td>
      <td className={CELL}>
        <SharingPills
          visibility={row.visibility}
          label={sharingText(row, own)}
          canEdit={own ? null : row.canEdit}
          labelTestId={PAGES_LIST_TEST_IDS.rowSharing}
          accessTestId={PAGES_LIST_TEST_IDS.rowAccess}
        />
      </td>
      <td data-label="Used in" className={CELL} data-testid={PAGES_LIST_TEST_IDS.rowUsedIn}>
        <span className="block whitespace-nowrap text-ink">
          {playbooksText(row.usedIn.playbooks)}
        </span>
        {second !== null && (
          <span className="block text-[12px] whitespace-nowrap text-ink-muted">{second}</span>
        )}
      </td>
      <td
        data-label="Length"
        className={`${CELL} ${OPTIONAL_CELL} font-mono text-[12.5px] whitespace-nowrap text-ink-muted`}
      >
        {row.length.toLocaleString('en-US')}
        {row.files > 0 && (
          <span data-testid={PAGES_LIST_TEST_IDS.rowFiles} className="block font-sans text-[12px]">
            {filesText(row.files)}
          </span>
        )}
      </td>
      <td data-label="Updated" className={`${CELL} whitespace-nowrap text-ink-muted`}>
        {row.updated}
      </td>
      <td className={`${CELL} card-actions text-right lg:whitespace-nowrap`}>
        <span className="inline-flex flex-wrap items-center justify-end gap-x-3 max-list:justify-start">
          <Link
            to={href}
            aria-label={`${row.canEdit ? 'Edit' : 'View'} ${row.name}`}
            data-testid={PAGES_LIST_TEST_IDS.rowOpen}
            className={ACTION}
          >
            {row.canEdit ? 'Edit' : 'View'}
          </Link>
          {!own && (
            <button
              type="button"
              aria-label={`Duplicate ${row.name}`}
              data-testid={PAGES_LIST_TEST_IDS.rowDuplicate}
              disabled={duplicating}
              className={ACTION}
              onClick={() => onDuplicate(row)}
            >
              Duplicate
            </button>
          )}
        </span>
      </td>
    </tr>
  );
}
