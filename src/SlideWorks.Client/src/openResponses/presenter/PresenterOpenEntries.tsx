import type { ControlEntry, OpenResponseKind } from '../types';
import { OPEN_PRESENTER_IDS as IDS } from './testIds';
import { useHeldEntries } from './useHeldEntries';

type Props = {
  entries: ControlEntry[];
  kind: OpenResponseKind;
  busy: boolean;
  onToggle(entry: ControlEntry, used: HTMLElement): void;
  buttonClass: string;
};

// The entries in the presenter window's panel, in the server's order, which is held while the list is in use.
export function PresenterOpenEntries({ entries, kind, busy, onToggle, buttonClass }: Props) {
  const { rows, listProps, takesPress } = useHeldEntries(entries, kind);

  return (
    <ul {...listProps} aria-label="Entries" className="grid grid-cols-1 gap-1">
      {rows.map((row) => {
        const { key, item: entry, gone } = row;
        const toggleId = entry.hidden ? IDS.restore(entry.number) : IDS.hide(entry.number);
        return (
          <li
            key={key}
            data-row={key}
            // A row whose entry has gone has no number: another entry may have it now.
            data-testid={gone ? undefined : IDS.entry(entry.number)}
            data-entry-number={gone ? undefined : entry.number}
            className="flex items-center gap-2 rounded-md bg-white/5 px-2 py-1"
          >
            <span className="min-w-0 flex-1 wrap-anywhere">
              {entry.text}
              {entry.hidden ? ' · Hidden' : ''}
            </span>
            {entry.count !== undefined && (
              <span className="font-mono text-xs text-[#94a3b8]">{entry.count}</span>
            )}
            <button
              type="button"
              data-testid={gone ? undefined : toggleId}
              aria-label={entry.hidden ? `Restore ${entry.text}` : `Hide ${entry.text}`}
              aria-disabled={busy || gone || undefined}
              className={buttonClass}
              onClick={(event) => {
                if (takesPress(event, row)) onToggle(entry, event.currentTarget);
              }}
            >
              {entry.hidden ? 'Restore' : 'Hide'}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
