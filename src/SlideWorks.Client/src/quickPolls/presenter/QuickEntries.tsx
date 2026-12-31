import { useRef } from 'react';
import type { ControlEntry, OpenResponseKind } from '../../openResponses/types';
import { useHeldRows } from './useHeldRows';

type Props = {
  entries: ControlEntry[];
  kind: OpenResponseKind;
  testIds: { entries: string; entry: string; entryToggle: string; noEntries: string };
  hide(number: number): Promise<boolean>;
  restore(number: number): Promise<boolean>;
  // True while a press is not to count.
  ignore?(): boolean;
  listClass: string;
  rowClass: string;
  buttonClass: string;
};

// A quick word cloud's words or short text's answers in the presenter's panel and strip (SW-619 C7), the hidden ones
// marked so they can be restored. Words are most first, as the server sends them; answers are newest first. The order is
// held while the list is in use (useHeldRows), so a press reaches the row aimed at. A caller keys this by the round.
export function QuickEntries({
  entries,
  kind,
  testIds,
  hide,
  restore,
  ignore,
  listClass,
  rowClass,
  buttonClass,
}: Props) {
  // The rows with a call on its way: a second press would send it again.
  const pending = useRef(new Set<string>());
  // A word's number is its place in the count, so the row follows the word, whatever its casing; an answer's number is
  // its guest's.
  const keyOf = (entry: ControlEntry) =>
    kind === 'word-cloud' ? entry.text.toLowerCase() : String(entry.number);
  const sorted =
    kind === 'word-cloud'
      ? entries
      : [...entries].sort((left, right) => right.number - left.number);
  const { rows, listProps, movedUnderFinger } = useHeldRows(sorted, keyOf);

  if (rows.length === 0)
    return (
      <p data-testid={testIds.noEntries} className="text-sm text-[#94a3b8]">
        {kind === 'word-cloud' ? 'No words yet' : 'No answers yet'}
      </p>
    );

  const toggle = async (key: string, entry: ControlEntry) => {
    if (pending.current.has(key) || ignore?.() || movedUnderFinger(key)) return;
    pending.current.add(key);
    await (entry.hidden ? restore : hide)(entry.number);
    pending.current.delete(key);
  };

  return (
    <ul
      {...listProps}
      data-testid={testIds.entries}
      aria-label="Entries"
      className={`grid grid-cols-1 ${listClass}`}
    >
      {rows.map(({ key, item: entry, gone }) => (
        <li
          key={key}
          data-row={key}
          data-entry-number={gone ? undefined : entry.number}
          data-testid={testIds.entry}
          className={`flex items-center gap-2 ${rowClass}`}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span dir="auto">{entry.text}</span>
            {entry.hidden ? ' · Hidden' : ''}
          </span>
          {entry.count !== undefined && (
            <span className="font-mono text-xs text-[#94a3b8]">{entry.count}</span>
          )}
          <button
            type="button"
            data-testid={testIds.entryToggle}
            aria-label={`${entry.hidden ? 'Restore' : 'Hide'} ${entry.text}`}
            // Its word has gone while the list was held: there is nothing to send.
            aria-disabled={gone || undefined}
            className={`${buttonClass} aria-disabled:opacity-60`}
            onClick={(event) => {
              if (!gone && event.detail <= 1) void toggle(key, entry);
            }}
          >
            {entry.hidden ? 'Restore' : 'Hide'}
          </button>
        </li>
      ))}
    </ul>
  );
}
