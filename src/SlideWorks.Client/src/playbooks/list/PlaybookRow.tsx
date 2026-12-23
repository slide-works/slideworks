import templatesJson from '@contracts/templates.json' with { type: 'json' };
import { filesText } from '../pages/fileList/filesText';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { Link } from 'react-router-dom';
import type { PlaybookRowView, PlaybookVisibility } from '../types';

export type RowKind = 'mine' | 'public';

// A playbook that names no template gets this one (D10).
const DEFAULT_TEMPLATE = templatesJson.templates.find((entry) => entry.isDefault)!.label;

const VISIBILITY: Record<PlaybookVisibility, string> = { private: 'Private', public: 'Public' };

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
const ACTION = 'text-meta font-medium text-accent-dark hover:underline';

// One playbook of the list. Every string the row shows is the playbook's own and is drawn as text.
export function PlaybookRow({
  row,
  kind,
  duplicating,
  onDuplicate,
}: {
  row: PlaybookRowView;
  kind: RowKind;
  duplicating: boolean;
  onDuplicate(row: PlaybookRowView): void;
}) {
  const href = `/playbooks/${encodeURIComponent(row.id)}`;
  const { template } = row;
  return (
    <tr
      data-testid={PLAYBOOKS_TEST_IDS.row}
      data-playbook-id={row.id}
      className="border-b border-edge last:border-b-0 hover:bg-ground/50"
    >
      <td className={CELL}>
        <span data-testid={PLAYBOOKS_TEST_IDS.rowName} className="block font-semibold text-ink">
          {row.name}
        </span>
        <span className="block font-mono text-[12px] text-ink-muted">{row.shortName}</span>
        {kind === 'public' && row.owner !== null && (
          <span className="block text-[12px] text-ink-muted">by {row.owner}</span>
        )}
      </td>
      <td className={`${CELL} max-w-sm text-ink-muted`}>{row.purpose}</td>
      <td className={CELL}>
        {template === null ? (
          <span className="text-ink-muted">Default template ({DEFAULT_TEMPLATE})</span>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-1.5">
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
      <td className={`${CELL} font-mono text-[12.5px] whitespace-nowrap text-ink-muted`}>
        {inputsText(row)}
      </td>
      <td className={`${CELL} whitespace-nowrap text-ink-muted`}>
        <span data-testid={PLAYBOOKS_TEST_IDS.rowParts}>{partsText(row)}</span>
        {row.parts.missing > 0 && (
          <span
            data-testid={PLAYBOOKS_TEST_IDS.rowMissing}
            title="A page in this playbook is private or deleted. Runs skip it."
            className="ml-1.5 inline-flex rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn"
          >
            {row.parts.missing} missing
          </span>
        )}
        {row.parts.files > 0 && (
          <span data-testid={PLAYBOOKS_TEST_IDS.rowFiles} className="block text-[12px]">
            {filesText(row.parts.files)}
          </span>
        )}
      </td>
      <td className={CELL}>
        <span
          data-testid={PLAYBOOKS_TEST_IDS.rowVisibility}
          className="inline-flex rounded-full bg-panel-2 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-muted"
        >
          {VISIBILITY[row.visibility]}
        </span>
      </td>
      <td className={`${CELL} whitespace-nowrap text-ink-muted`}>{row.updated}</td>
      <td className={`${CELL} text-right whitespace-nowrap`}>
        <span className="inline-flex items-center gap-3">
          {kind === 'mine' ? (
            <Link
              to={href}
              aria-label={`Edit ${row.name}`}
              data-testid={PLAYBOOKS_TEST_IDS.rowOpen}
              className={ACTION}
            >
              Edit
            </Link>
          ) : (
            <>
              <Link
                to={href}
                aria-label={`View ${row.name}`}
                data-testid={PLAYBOOKS_TEST_IDS.rowOpen}
                className={ACTION}
              >
                View
              </Link>
              <button
                type="button"
                aria-label={`Duplicate ${row.name}`}
                disabled={duplicating}
                className={ACTION}
                onClick={() => onDuplicate(row)}
              >
                Duplicate
              </button>
            </>
          )}
        </span>
      </td>
    </tr>
  );
}
