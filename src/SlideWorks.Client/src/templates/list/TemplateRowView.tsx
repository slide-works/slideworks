import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { MoreMenu, type MoreMenuItem } from '../../components/MoreMenu';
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
// Two lines at most; a long word breaks rather than widening the column.
const NAME = 'line-clamp-2 font-semibold text-ink [overflow-wrap:anywhere]';
const ACTION = 'btn-ghost px-2 py-1 no-underline whitespace-nowrap';
// The widest a Type line or a Palette pill gets before it is cut short. The page stops growing at about 1100 px, so no
// wider screen gives them more.
const CLIP = 'block min-w-0 truncate list:max-w-28 min-[68.75rem]:max-w-36';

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
  // The server words the type as "heading font / body font".
  const fonts = row.type.split(' / ');
  const palette = row.paletteLocked ? `${row.palette} · locked` : row.palette;
  const more: MoreMenuItem[] = [
    {
      label: 'Download',
      testId: TEMPLATES_TEST_IDS.rowDownload,
      ariaLabel: `Download ${row.name} as a bundle`,
      href: bundleUrl(row.id),
    },
  ];
  if (row.status !== 'archived')
    more.push({
      label: 'Archive',
      testId: TEMPLATES_TEST_IDS.rowArchive,
      ariaLabel: `Archive ${row.name}`,
      onSelect: () => onArchive(row),
    });
  // A built-in has no page of its own, so its name is not a link.
  const href = kind === 'mine' ? editUrl : kind === 'shared' ? viewUrl : null;
  return (
    <tr
      data-testid={TEMPLATES_TEST_IDS.row}
      data-template-id={row.id}
      // No line under the table's last row: the panel's own border is there.
      className="border-b border-edge [tbody:last-child>&:last-child]:border-b-0 hover:bg-ground/50"
    >
      {/* From `list` up this column takes the width the others leave, and its text is cut to fit. */}
      <td className={`${CELL} card-title list:w-full list:max-w-0`}>
        <span className="flex items-center gap-3">
          <TemplateThumb row={row} kind={kind} />
          <span className="min-w-0 list:min-w-24">
            {href === null ? (
              <span data-testid={TEMPLATES_TEST_IDS.rowName} title={row.name} className={NAME}>
                {row.name}
              </span>
            ) : (
              <Link
                to={href}
                data-testid={TEMPLATES_TEST_IDS.rowName}
                title={row.name}
                className={`${NAME} no-underline hover:text-accent pointer-coarse:min-h-11 pointer-coarse:content-center`}
              >
                {row.name}
              </Link>
            )}
            <span
              data-testid={TEMPLATES_TEST_IDS.rowShortName}
              title={row.shortName}
              className="block font-mono text-[12px] text-ink-muted max-list:[overflow-wrap:anywhere] list:truncate"
            >
              {row.shortName}
            </span>
            {kind === 'shared' && row.owner !== null && (
              <span title={row.owner} className="block truncate text-[12px] text-ink-muted">
                by {row.owner}
              </span>
            )}
          </span>
        </span>
      </td>
      <td title={row.type} className={`${CELL} ${OPTIONAL_CELL} text-ink-muted`}>
        {fonts.map((font, index) => (
          <Fragment key={index}>
            {/* Read out and copied as one "heading / body", drawn as two lines. */}
            {index > 0 && <span className="sr-only"> / </span>}
            <span className={CLIP}>{font}</span>
          </Fragment>
        ))}
      </td>
      <td data-label="Palette" className={`${CELL} ${OPTIONAL_CELL} text-ink-muted`}>
        <span title={palette} className="pill pill-neutral max-w-full">
          <span className={CLIP}>{palette}</span>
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
      <td
        className={`${CELL} card-actions text-right list:whitespace-nowrap max-list:[&_[role=menuitem]]:justify-start!`}
      >
        <span className="inline-flex items-center justify-end gap-2 max-list:flex-wrap max-list:justify-start">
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
              <MoreMenu
                testId={TEMPLATES_TEST_IDS.rowMore}
                label={`More actions for ${row.name}`}
                toggleClassName="px-2 py-1"
                items={more}
              />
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
