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

// The entries in the phone remote's strip, in the server's order, which is held while the list is in use.
export function SpeakerOpenEntries({ entries, kind, busy, onToggle, buttonClass }: Props) {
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
            data-entry-number={gone ? undefined : entry.number}
            className="flex gap-2"
          >
            <span className="min-w-0 flex-1 text-sm wrap-anywhere">
              {entry.text}
              {entry.hidden ? ' · Hidden' : ''}
            </span>
            <button
              type="button"
              // A row whose entry has gone has no number: another entry may have it now.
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
