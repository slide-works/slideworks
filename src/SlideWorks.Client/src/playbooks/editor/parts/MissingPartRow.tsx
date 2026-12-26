import { PARTS_TEST_IDS } from './testIds';
import type { PagePart } from './partsModel';

export type MissingPartRowProps = {
  index: number;
  last: boolean;
  part: PagePart;
  readOnly: boolean;
  onMove(by: -1 | 1): void;
  onRemove(): void;
  onFindAnother(): void;
};

// A page that is gone for this reader: why, and what the runs do about it (D2). One never shared with them is told
// apart from a deleted or private one (C10).
export function MissingPartRow({
  index,
  last,
  part,
  readOnly,
  onMove,
  onRemove,
  onFindAnother,
}: MissingPartRowProps) {
  const missing = part.missing;
  const who = part.owner ?? 'You';
  // The day is enough: the server's time also says the clock and zone.
  const since = missing?.since?.replace(/ \d{2}:\d{2}.*$/, '');
  // A page that isn't shared with the reader has no name to call it by.
  const called = part.name ?? `part ${index + 1}`;
  const text =
    missing === null
      ? ''
      : missing.why === 'notShared'
        ? `A page you can't open. Runs skip it. Ask ${who} to share it.`
        : missing.why === 'private'
          ? `${who} made this page private on ${since}. Runs skip this part, and the agent says so at the end.`
          : `${who} deleted this page on ${since}. Runs skip this part.`;
  return (
    <li
      data-testid={PARTS_TEST_IDS.part}
      className="panel grid grid-cols-1 gap-1 border-warn p-3 wrap-anywhere"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-5 shrink-0 text-meta text-ink-muted tabular-nums">{index + 1}</span>
        <b data-testid={PARTS_TEST_IDS.partName} className="text-ink">
          {part.name ?? 'Missing part'}
        </b>
        <span className="pill pill-warn">Missing</span>
        {!readOnly && (
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveUp}
              className="btn-ghost"
              aria-label={`Move ${called} up`}
              disabled={index === 0}
              onClick={() => onMove(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.moveDown}
              className="btn-ghost"
              aria-label={`Move ${called} down`}
              disabled={last}
              onClick={() => onMove(1)}
            >
              ↓
            </button>
          </span>
        )}
      </div>
      <p data-testid={PARTS_TEST_IDS.missing} className="text-meta text-warn">
        {text}
      </p>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid={PARTS_TEST_IDS.findAnother}
            className="btn-ghost"
            aria-label={`Find another page… for ${called}`}
            onClick={onFindAnother}
          >
            Find another page…
          </button>
          <button
            type="button"
            data-testid={PARTS_TEST_IDS.remove}
            className="btn-ghost"
            aria-label={`Remove ${called}`}
            onClick={onRemove}
          >
            Remove
          </button>
        </div>
      )}
    </li>
  );
}
