import { filesText } from '../../pages/files/fileWords';
import { PARTS_TEST_IDS } from './testIds';
import type { PagePart } from './partsModel';
import { VISIBILITY_LABEL } from '../../../components/sharing/shareLabel';

export type PartRowProps = {
  index: number;
  last: boolean;
  part: PagePart;
  readOnly: boolean;
  onMove(by: -1 | 1): void;
  onRemove(): void;
  onView(): void;
};

// A page in the parts list: its name, who owns it and how long it is and the files it brings, with View, move and Remove.
export function PartRow({ index, last, part, readOnly, onMove, onRemove, onView }: PartRowProps) {
  const owner = [part.shortName, part.owner === null ? 'Yours' : `by ${part.owner}`]
    .filter((bit) => bit !== null)
    .join(' · ');
  const size = [
    part.length === null ? null : `${part.length.toLocaleString('en-US')} characters`,
    !part.files
      ? null
      : `${filesText(part.files)}${part.filesChanged === null ? '' : `, changed ${part.filesChanged}`}`,
  ]
    .filter((bit) => bit !== null)
    .join(' · ');
  return (
    <li data-testid={PARTS_TEST_IDS.part} className="panel flex flex-wrap items-center gap-2 p-3">
      <span className="w-5 shrink-0 text-meta text-ink-muted tabular-nums">{index + 1}</span>
      <div className="grid min-w-0 flex-1 basis-44 wrap-anywhere">
        <b data-testid={PARTS_TEST_IDS.partName} className="text-ink">
          {part.name}
        </b>
        {part.purpose && <span className="text-meta text-ink">{part.purpose}</span>}
        <span data-testid={PARTS_TEST_IDS.partMeta} className="text-meta text-ink-muted">
          {owner}
          {part.visibility !== null && (
            <>
              {' · '}
              <span className={`pill ${part.visibility === 'public' ? 'pill-ok' : 'pill-neutral'}`}>
                {VISIBILITY_LABEL[part.visibility]}
              </span>
            </>
          )}
          {size !== '' && ` · ${size}`}
        </span>
      </div>
      <span className="ml-auto flex flex-wrap justify-end gap-1 max-sm:basis-full">
        <button
          type="button"
          data-testid={PARTS_TEST_IDS.view}
          className="btn-ghost"
          aria-label={`View ${part.name}`}
          onClick={onView}
        >
          View
        </button>
        {!readOnly && (
          <>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveUp}
              className="btn-ghost"
              aria-label={`Move ${part.name} up`}
              disabled={index === 0}
              onClick={() => onMove(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveDown}
              className="btn-ghost"
              aria-label={`Move ${part.name} down`}
              disabled={last}
              onClick={() => onMove(1)}
            >
              ↓
            </button>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.remove}
              className="btn-ghost"
              aria-label={`Remove ${part.name}`}
              onClick={onRemove}
            >
              Remove
            </button>
          </>
        )}
      </span>
    </li>
  );
}
