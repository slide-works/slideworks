import type { DirectoryView, TeamPeopleView } from '../../api/types';

type TeamPeopleProps = {
  teamName: string;
  directory: DirectoryView;
  people: TeamPeopleView | 'loading' | 'failed';
};

// Who is on a team, read only: membership is changed in the directory.
export function TeamPeople({ teamName, directory, people }: TeamPeopleProps) {
  if (people === 'loading') {
    return (
      <p role="status" className="mb-2 ml-12 text-meta text-ink-muted">
        Loading…
      </p>
    );
  }
  if (people === 'failed') {
    return (
      <p
        role="alert"
        data-testid="sharing-team-people-error"
        className="mb-2 ml-12 text-meta text-bad"
      >
        Couldn&apos;t load the people on this team.
      </p>
    );
  }
  const more = people.total - people.people.length;
  return (
    <div
      data-testid="sharing-team-people"
      className="mr-2.5 mb-2 ml-12 rounded-lg @max-[14rem]:ml-2.5 border border-edge bg-panel-2 text-meta"
    >
      <p className="border-b border-edge px-2.5 py-1.5 text-xs text-ink-muted">
        From {directory.name}
        {directory.lastRead !== null && `, read ${directory.lastRead}`}
      </p>
      <ul
        tabIndex={0}
        aria-label={`People in ${teamName}`}
        className="max-h-40 overflow-y-auto px-2.5 py-1"
      >
        {people.people.map((person) => (
          <li
            key={person.email}
            data-testid="sharing-team-person"
            className="flex flex-wrap justify-between gap-x-2 py-0.5 [overflow-wrap:anywhere]"
          >
            {person.name !== null && <span className="text-ink">{person.name}</span>}
            <span className="text-ink-muted">{person.email}</span>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p data-testid="sharing-team-more" className="px-2.5 py-1 text-ink-muted">
          and {more} more
        </p>
      )}
    </div>
  );
}
