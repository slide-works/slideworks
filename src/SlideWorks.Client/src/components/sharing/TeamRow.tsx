import { useState } from 'react';
import { getTeamPeople } from '../../api/teams';
import type {
  DeckAccessLevel,
  DirectoryView,
  SharingTeamView,
  TeamPeopleView,
} from '../../api/types';
import { countOf } from './countOf';
import { RowControls } from './RowControls';
import { TeamIcon } from './TeamIcon';
import { TeamPeople } from './TeamPeople';

export type TeamEntry = SharingTeamView & { isNew: boolean };

type TeamRowProps = {
  team: TeamEntry;
  directory: DirectoryView | null;
  paused: boolean;
  onAccess(access: DeckAccessLevel): void;
  onRemove(): void;
};

// One team on the list: its name and size, who is on it, an access select and Remove. A team the directory deleted can
// only be removed. Each control's name includes the team.
export function TeamRow({ team, directory, paused, onAccess, onRemove }: TeamRowProps) {
  const [shown, setShown] = useState(false);
  // Read the first time the list is opened, and again only after a failure.
  const [people, setPeople] = useState<TeamPeopleView | 'loading' | 'failed' | null>(null);
  const reachable = directory !== null && !team.gone;

  const toggle = () => {
    setShown(!shown);
    if (shown || (people !== null && people !== 'failed')) return;
    setPeople('loading');
    getTeamPeople(team.id).then(setPeople, () => setPeople('failed'));
  };

  return (
    <li data-testid="sharing-team">
      <div className="flex items-center gap-2.5 px-2.5 py-1.5 @max-[430px]:flex-wrap">
        <TeamIcon muted={!reachable || paused} />
        <div
          className={`min-w-0 flex-1 text-meta ${paused ? 'opacity-60' : ''} [overflow-wrap:anywhere] @max-[430px]:basis-[60%]`}
        >
          <b data-testid="sharing-team-name" className="block text-ink">
            {team.name}
          </b>
          {directory === null ? (
            <span data-testid="sharing-team-off" className="block text-warn">
              No team directory is set up. Nobody gets in through it.
            </span>
          ) : team.gone ? (
            <span data-testid="sharing-team-gone" className="block text-warn">
              No longer in {directory.name}. Nobody gets in through it.
            </span>
          ) : (
            <>
              <span className="block text-ink-muted">
                <span data-testid="sharing-team-count">
                  {countOf(team.people, 'person', 'people')}
                </span>
                {!team.isNew && team.peopleWhenShared !== team.people && (
                  <span data-testid="sharing-team-was">
                    , {team.peopleWhenShared} when you shared
                  </span>
                )}
                {' · '}
                <button
                  type="button"
                  data-testid="sharing-team-show"
                  aria-expanded={shown}
                  aria-label={`${shown ? 'Hide' : 'Show'} people in ${team.name}`}
                  className="text-accent-dark underline"
                  onClick={toggle}
                >
                  {shown ? 'Hide people' : 'Show people'}
                </button>
              </span>
              {directory.stale && directory.lastRead !== null && (
                <span data-testid="sharing-team-stale" className="block text-warn">
                  Last read {directory.lastRead}
                </span>
              )}
            </>
          )}
        </div>
        <RowControls
          testId="sharing-team"
          name={team.name}
          isNew={team.isNew}
          paused={paused}
          access={team.gone ? null : team.access}
          onAccess={onAccess}
          onRemove={onRemove}
        />
      </div>
      {shown && reachable && people !== null && (
        <TeamPeople teamName={team.name} directory={directory} people={people} />
      )}
    </li>
  );
}
