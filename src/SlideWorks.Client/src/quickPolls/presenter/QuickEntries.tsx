import { useRef } from 'react';
import type { ControlEntry, OpenResponseKind } from '../../openResponses/types';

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
// marked so they can be restored. Words are most first, as the server sends them; answers are newest first.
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
  const pending = useRef(new Set<string | number>());
  // A word's number is its place in the count, so the row follows the word; an answer's number is its guest's.
  const keyOf = (entry: ControlEntry) => (kind === 'word-cloud' ? entry.text : entry.number);
  const shown =
    kind === 'word-cloud'
      ? entries
      : [...entries].sort((left, right) => right.number - left.number);

  if (shown.length === 0)
    return (
      <p data-testid={testIds.noEntries} className="text-sm text-[#94a3b8]">
        {kind === 'word-cloud' ? 'No words yet' : 'No answers yet'}
      </p>
    );

  const toggle = async (entry: ControlEntry) => {
    const key = keyOf(entry);
    if (pending.current.has(key) || ignore?.()) return;
    pending.current.add(key);
    await (entry.hidden ? restore : hide)(entry.number);
    pending.current.delete(key);
  };

  return (
    <ul
      data-testid={testIds.entries}
      aria-label="Entries"
      className={`grid grid-cols-1 ${listClass}`}
    >
      {shown.map((entry) => (
        <li
          key={keyOf(entry)}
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
            className={buttonClass}
            onClick={(event) => {
              if (event.detail <= 1) void toggle(entry);
            }}
          >
            {entry.hidden ? 'Restore' : 'Hide'}
          </button>
        </li>
      ))}
    </ul>
  );
}
