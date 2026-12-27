import templatesJson from '@contracts/templates.json' with { type: 'json' };
import { filesText } from '../pages/files/fileWords';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { OPTIONAL_CELL, breaksLongWords } from '../../pages/decks/LedgerHead';
import { Link } from 'react-router-dom';
import type { PlaybookRowView } from '../types';
import type { LooksView } from '../../api/types';
import { paletteFor } from '../../look/templateLooks';
import { SharingPills } from './SharingPills';
import { sharingText } from './sharingText';

export type RowKind = 'mine' | 'shared' | 'public';

const MISSING_TITLE = {
  own: 'A page in this playbook is private or deleted. Runs skip it.',
  other: "A page in this playbook can't be opened by you. Runs skip it.",
};

// A playbook that names no template gets this one (D10).
const DEFAULT_TEMPLATE = templatesJson.templates.find((entry) => entry.isDefault)!.label;

const NOT_USABLE = { notShared: 'not shared with you', archived: 'archived', missing: 'missing' };

// "2 + 2 optional", "1", "2 optional" or "None".
export function inputsText(row: PlaybookRowView): string {
  const { requiredInputs: required, optionalInputs: optional } = row;
  if (required === 0 && optional === 0) return 'None';
  if (optional === 0) return `${required}`;
  if (required === 0) return `${optional} optional`;
  return `${required} + ${optional} optional`;
}

// "3 pages + own text", "1 page", or "own text" when there are no pages.
export function partsText({ parts }: PlaybookRowView): string {
  if (parts.pages === 0) return 'own text';
  const pages = parts.pages === 1 ? '1 page' : `${parts.pages} pages`;
  return parts.ownText ? `${pages} + own text` : pages;
}

const CELL = 'px-3 py-2 align-middle';
const ACTION = 'tap text-meta font-medium text-accent-dark hover:underline';

// The template's accent colour, when its palette is one /api/looks has the colours of. A null ref is
// the default template.
function Swatch({ looks, templateRef }: { looks: LooksView | null; templateRef: string | null }) {
  const found = looks?.templates.find((entry) =>
    templateRef === null ? entry.isDefault : entry.ref === templateRef,
  );
  if (!looks || !found) return null;
  const palette = paletteFor(looks, found);
  if (!palette || (found.lockedPalette !== null && palette.name !== found.lockedPalette))
    return null;
  return (
    <span
      aria-hidden
      data-testid={PLAYBOOKS_TEST_IDS.templateSwatch}
      className="size-3 shrink-0 rounded-[3px] border border-edge-strong"
      style={{ backgroundColor: palette.tokens.accent }}
    />
  );
}

// One playbook of the list. Every string the row shows is the playbook's own and is drawn as text.
export function PlaybookRow({
  row,
  kind,
  looks,
  duplicating,
  onDuplicate,
}: {
  row: PlaybookRowView;
  kind: RowKind;
  looks: LooksView | null;
  duplicating: boolean;
  onDuplicate(row: PlaybookRowView): void;
}) {
  const href = `/playbooks/${encodeURIComponent(row.id)}`;
  const { template } = row;
  const own = kind === 'mine';
  const missing = (testId: string, spacing: string) => (
    <span
      data-testid={testId}
      title={own ? MISSING_TITLE.own : MISSING_TITLE.other}
      className={`${spacing} rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn`}
    >
      {row.parts.missing} missing
    </span>
  );
  return (
    <tr
      data-testid={PLAYBOOKS_TEST_IDS.row}
      data-playbook-id={row.id}
      // No line under the table's last row: the panel's own border is there.
      className="border-b border-edge [tbody:last-child>&:last-child]:border-b-0 hover:bg-ground/50"
    >
      <td className={`${CELL} card-title ${breaksLongWords(row.name, row.shortName, row.owner)}`}>
        <Link
          to={href}
          data-testid={PLAYBOOKS_TEST_IDS.rowName}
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
        {/* The Parts column is left out from 900 to 1023 px; its warning is not. */}
        {row.parts.missing > 0 &&
          missing(PLAYBOOKS_TEST_IDS.rowMissingNarrow, 'hidden list:max-lg:inline-flex')}
      </td>
      <td className={`${CELL} card-line max-w-sm text-ink-muted ${breaksLongWords(row.purpose)}`}>
        {row.purpose}
      </td>
      <td data-label="Template" className={CELL}>
        {template === null ? (
          <span className="inline-flex items-center gap-1.5">
            <Swatch looks={looks} templateRef={null} />
            <span className="text-ink-muted">Default template ({DEFAULT_TEMPLATE})</span>
          </span>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {template.usable && <Swatch looks={looks} templateRef={template.ref} />}
            <span className="text-ink">{template.name}</span>
            {!template.usable && (
              <span
                data-testid={PLAYBOOKS_TEST_IDS.templateTag}
                title="You can't use this template"
                className="inline-flex rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium whitespace-nowrap text-warn"
              >
                {template.reason !== null && NOT_USABLE[template.reason]}
              </span>
            )}
          </span>
        )}
      </td>
      <td
        data-label="Inputs"
        className={`${CELL} ${OPTIONAL_CELL} font-mono text-[12.5px] whitespace-nowrap text-ink-muted`}
      >
        {inputsText(row)}
      </td>
      <td className={`${CELL} ${OPTIONAL_CELL} text-ink-muted`}>
        <span className="flex flex-wrap items-center gap-x-1.5">
          <span data-testid={PLAYBOOKS_TEST_IDS.rowParts}>{partsText(row)}</span>
          {row.parts.missing > 0 && missing(PLAYBOOKS_TEST_IDS.rowMissing, 'inline-flex')}
        </span>
        {row.parts.files > 0 && (
          <span data-testid={PLAYBOOKS_TEST_IDS.rowFiles} className="block text-[12px]">
            {filesText(row.parts.files)}
          </span>
        )}
      </td>
      <td className={CELL}>
        <SharingPills
          visibility={row.visibility}
          label={sharingText(row, own)}
          canEdit={own ? null : row.canEdit}
          labelTestId={PLAYBOOKS_TEST_IDS.rowVisibility}
          accessTestId={PLAYBOOKS_TEST_IDS.rowAccess}
        />
      </td>
      <td data-label="Updated" className={`${CELL} text-ink-muted xl:whitespace-nowrap`}>
        {row.updated}
      </td>
      <td className={`${CELL} card-actions text-right lg:whitespace-nowrap`}>
        <span className="inline-flex flex-wrap items-center justify-end gap-x-3 max-list:justify-start lg:flex-nowrap">
          <Link
            to={href}
            aria-label={`${row.canEdit ? 'Edit' : 'View'} ${row.name}`}
            data-testid={PLAYBOOKS_TEST_IDS.rowOpen}
            className={ACTION}
          >
            {row.canEdit ? 'Edit' : 'View'}
          </Link>
          {!own && (
            <button
              type="button"
              aria-label={`Duplicate ${row.name}`}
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
