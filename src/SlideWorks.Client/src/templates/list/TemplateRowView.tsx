import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { OPTIONAL_CELL } from '../../pages/decks/LedgerHead';
import { SharingPill } from '../../pages/decks/SharingPill';
import { SHARING_TONE } from '../../pages/decks/sharingTone';
import { bundleUrl } from '../bundle';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { TemplateRow } from '../types';
import { TemplateThumb } from './TemplateThumb';

export type RowKind = 'mine' | 'shared' | 'builtIn';

type Status = { label: string; tone: string };

// A published template with changes waiting says both: the version in use and the one to come.
function statusesOf(row: TemplateRow, kind: RowKind): Status[] {
  if (kind === 'builtIn') return [{ label: 'Built-in', tone: 'pill-ok' }];
  if (row.status === 'archived') return [{ label: 'Archived', tone: 'pill-neutral' }];
  if (row.status === 'draft') {
    const checks = row.checksLeft === 1 ? 'check' : 'checks';
    const label = row.checksLeft > 0 ? `Draft · ${row.checksLeft} ${checks} to fix` : 'Draft';
    return [{ label, tone: 'pill-warn' }];
  }
  const published = { label: `Published · v${row.version}`, tone: 'pill-ok' };
  return row.draftWaiting
    ? [published, { label: `Draft of v${row.version + 1} waiting`, tone: 'pill-warn' }]
    : [published];
}

// Who can use the template, in the words and tones the decks list uses. A built-in is everyone's; a
// named one shared with the caller gives no count of its viewers.
function Sharing({ row, kind }: { row: TemplateRow; kind: RowKind }) {
  if (kind === 'builtIn') return <span className="pill pill-neutral">Everyone</span>;
  if (kind === 'shared' && row.sharing === 'named')
    return <span className={`pill ${SHARING_TONE.named}`}>Shared with you</span>;
  return <SharingPill sharing={row.sharing} viewerCount={row.viewerCount} teamCount={0} />;
}

const CELL = 'px-3 py-2 align-middle';
const NAME = 'block font-semibold text-ink';
const ACTION = 'btn-ghost px-2 py-1 no-underline';

// One template of the list. Every string the row shows is the template's own and is drawn as text.
export function TemplateRowView({
  row,
  kind,
  onShare,
  onArchive,
  onStartFrom,
}: {
  row: TemplateRow;
  kind: RowKind;
  onShare(row: TemplateRow): void;
  onArchive(row: TemplateRow): void;
  onStartFrom(row: TemplateRow): void;
}) {
  const statuses = statusesOf(row, kind);
  const editUrl = `/templates/${encodeURIComponent(row.id)}/edit`;
  const viewUrl = `/t/${encodeURIComponent(row.id)}`;
  // A built-in has no page of its own, so its name is not a link.
  const href = kind === 'mine' ? editUrl : kind === 'shared' ? viewUrl : null;
  return (
    <tr
      data-testid={TEMPLATES_TEST_IDS.row}
      data-template-id={row.id}
      // No line under the table's last row: the panel's own border is there.
      className="border-b border-edge [tbody:last-child>&:last-child]:border-b-0 hover:bg-ground/50"
    >
      <td className={`${CELL} card-title`}>
        <span className="flex items-center gap-3">
          <TemplateThumb row={row} kind={kind} />
          <span className="min-w-0">
            {href === null ? (
              <span data-testid={TEMPLATES_TEST_IDS.rowName} className={NAME}>
                {row.name}
              </span>
            ) : (
              <Link
                to={href}
                data-testid={TEMPLATES_TEST_IDS.rowName}
                className={`${NAME} no-underline hover:text-accent`}
              >
                {row.name}
              </Link>
            )}
            <span
              data-testid={TEMPLATES_TEST_IDS.rowShortName}
              className="block font-mono text-[12px] text-ink-muted md:whitespace-nowrap"
            >
              {row.shortName}
            </span>
            {kind === 'shared' && row.owner !== null && (
              <span className="block text-[12px] text-ink-muted">by {row.owner}</span>
            )}
          </span>
        </span>
      </td>
      <td className={`${CELL} ${OPTIONAL_CELL} text-ink-muted`}>{row.type}</td>
      <td data-label="Palette" className={`${CELL} ${OPTIONAL_CELL} text-ink-muted`}>
        <span className="pill pill-neutral">
          {row.palette}
          {row.paletteLocked && ' · locked'}
        </span>
      </td>
      <td className={CELL}>
        <span data-testid={TEMPLATES_TEST_IDS.rowSharing}>
          <Sharing row={row} kind={kind} />
        </span>
      </td>
      <td
        data-label="Decks"
        className={`${CELL} text-right font-mono text-[12.5px] text-ink-muted`}
      >
        {row.deckCount}
      </td>
      <td className={CELL}>
        <span
          data-testid={TEMPLATES_TEST_IDS.rowStatus}
          className="inline-flex flex-wrap items-center gap-1"
        >
          {statuses.map(({ label, tone }, index) => (
            <Fragment key={label}>
              {index > 0 && ' '}
              <span className={`pill ${tone}`}>{label}</span>
            </Fragment>
          ))}
        </span>
      </td>
      <td className={`${CELL} card-actions text-right lg:whitespace-nowrap`}>
        <span className="inline-flex flex-wrap items-center justify-end gap-2 max-md:justify-start">
          {kind === 'mine' && (
            <>
              <Link to={editUrl} aria-label={`Edit ${row.name}`} className={ACTION}>
                Edit
              </Link>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Share ${row.name}`}
                data-testid={TEMPLATES_TEST_IDS.rowShare}
                className={ACTION}
                onClick={() => onShare(row)}
              >
                Share
              </button>
              <a
                href={bundleUrl(row.id)}
                download
                aria-label={`Download ${row.name} as a bundle`}
                className={ACTION}
              >
                Download
              </a>
              {row.status !== 'archived' && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`Archive ${row.name}`}
                  className={ACTION}
                  onClick={() => onArchive(row)}
                >
                  Archive
                </button>
              )}
            </>
          )}
          {kind === 'shared' && (
            <Link to={viewUrl} aria-label={`View ${row.name}`} className={ACTION}>
              View
            </Link>
          )}
          {kind === 'builtIn' && (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Start from ${row.name}`}
              className={ACTION}
              onClick={() => onStartFrom(row)}
            >
              Start from this
            </button>
          )}
        </span>
      </td>
    </tr>
  );
}
