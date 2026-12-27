import type { DeckAccessLevel } from '../../api/types';

type RowControlsProps = {
  testId: 'sharing-person' | 'sharing-team';
  // The email or team name, part of each control's accessible name.
  name: string;
  isNew: boolean;
  paused: boolean;
  // Null when there is no access to choose: the row can only be removed.
  access: DeckAccessLevel | null;
  onAccess(access: DeckAccessLevel): void;
  onRemove(): void;
};

// The end of a row on the share list. At phone width, or with large text, it moves under the name, so neither is cut.
// The widths are in rem, so they follow the text's size.
export function RowControls({
  testId,
  name,
  isNew,
  paused,
  access,
  onAccess,
  onRemove,
}: RowControlsProps) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 @max-[27rem]:basis-full @max-[27rem]:flex-wrap @max-[27rem]:min-w-0 @max-[27rem]:pl-[38px] @max-[14rem]:pl-0">
      {isNew && (
        <span
          data-testid={`${testId}-new`}
          className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700"
        >
          New
        </span>
      )}
      {paused && (
        <span data-testid={`${testId}-paused`} className="pill pill-neutral">
          paused
        </span>
      )}
      {access !== null && (
        <select
          data-testid={`${testId}-access`}
          aria-label={`Access for ${name}`}
          className="rounded-md border border-edge-strong bg-panel px-1.5 py-1 text-meta text-ink pointer-coarse:min-h-11 pointer-coarse:text-[length:max(16px,var(--text-meta))] @max-[27rem]:min-w-0 @max-[27rem]:flex-1 @max-[27rem]:basis-28"
          value={access}
          onChange={(event) => onAccess(event.target.value === 'write' ? 'write' : 'read')}
        >
          <option value="read">Can view</option>
          <option value="write">Can edit</option>
        </select>
      )}
      <button
        type="button"
        data-testid={`${testId}-remove`}
        aria-label={`Remove ${name}`}
        className="btn-ghost"
        onClick={onRemove}
      >
        Remove
      </button>
    </div>
  );
}
