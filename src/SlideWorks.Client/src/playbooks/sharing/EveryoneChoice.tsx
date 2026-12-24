import type { DeckAccessLevel } from '../../api/types';
import { PLAYBOOK_SHARE_TEST_IDS } from './testIds';

// Under Public: what everyone signed in may do with it (D10).
export function EveryoneChoice({
  value,
  onChange,
}: {
  value: DeckAccessLevel;
  onChange(next: DeckAccessLevel): void;
}) {
  const canEdit = value === 'write';
  return (
    <div className="mt-2 grid gap-1.5 text-meta">
      <label className="flex flex-wrap items-center gap-2 text-ink">
        Everyone signed in
        <select
          data-testid={PLAYBOOK_SHARE_TEST_IDS.everyone}
          className="field w-auto py-1"
          value={value}
          onChange={(event) => onChange(event.target.value === 'write' ? 'write' : 'read')}
        >
          <option value="read">Can view</option>
          <option value="write">Can edit</option>
        </select>
      </label>
      {canEdit ? (
        <p
          data-testid={PLAYBOOK_SHARE_TEST_IDS.everyoneWarning}
          className="rounded-md border border-warn px-3 py-2 text-warn"
        >
          Anyone signed in can change this playbook, and what they save is used the next time anyone
          runs it. There are no versions to go back to, so duplicate it first if you want to keep a
          copy.
        </p>
      ) : (
        <p className="text-ink-muted">Only you, and anyone below with Can edit, can change it.</p>
      )}
      <p className="text-ink-muted">
        {canEdit && 'This includes people and teams below set to Can view. '}Only you can share it
        or delete it.
      </p>
    </div>
  );
}
