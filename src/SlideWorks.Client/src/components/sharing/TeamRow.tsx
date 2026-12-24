import type { DeckAccessLevel, SharingTeamView } from '../../api/types';

export type TeamEntry = SharingTeamView & { isNew: boolean };

type TeamRowProps = {
  team: TeamEntry;
  onAccess(access: DeckAccessLevel): void;
  onRemove(): void;
};

// One team on the list: its name and size, with an access select and Remove. Each control's name includes the team.
export function TeamRow({ team, onAccess, onRemove }: TeamRowProps) {
  return (
    <li data-testid="sharing-team" className="flex items-center gap-2.5 py-1.5">
      <span aria-hidden className="inline-block h-7 w-7 shrink-0 rounded-full bg-panel-2" />
      <div className="min-w-0 flex-1 text-meta">
        <b data-testid="sharing-team-name" className="block truncate text-ink">
          {team.name}
        </b>
        <span data-testid="sharing-team-count" className="block truncate text-ink-muted">
          {team.people} {team.people === 1 ? 'person' : 'people'}
        </span>
      </div>
      <select
        data-testid="sharing-team-access"
        aria-label={`Access for ${team.name}`}
        className="rounded-md border border-edge-strong bg-panel px-1.5 py-1 text-meta text-ink"
        value={team.access}
        onChange={(event) => onAccess(event.target.value === 'write' ? 'write' : 'read')}
      >
        <option value="read">Can view</option>
        <option value="write">Can edit</option>
      </select>
      <button
        type="button"
        data-testid="sharing-team-remove"
        aria-label={`Remove ${team.name}`}
        className="btn-ghost"
        onClick={onRemove}
      >
        Remove
      </button>
    </li>
  );
}
