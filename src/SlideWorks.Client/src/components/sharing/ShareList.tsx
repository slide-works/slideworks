import { useId, useState, type KeyboardEvent, type RefObject } from 'react';
import type { DeckAccessLevel, DirectoryView, SharingOwner, TeamRowView } from '../../api/types';
import { Avatar } from '../Avatar';
import { countOf } from './countOf';
import { FULL_EMAIL, PeopleField } from './PeopleField';
import { PersonRow, type PersonEntry } from './PersonRow';
import { Refusal } from './Refusal';
import { refusalWords, typedPerson } from './shareListRequest';
import { alsoNote, personRemovedNote, teamOf, teamRemovedNote } from './teamNotes';
import { TeamRow, type TeamEntry } from './TeamRow';
import { optionId, TeamSuggestions } from './TeamSuggestions';
import { useTeamOverlap } from './useTeamOverlap';
import { useTeamSearch } from './useTeamSearch';

export type ShareListValue = { people: PersonEntry[]; teams: TeamEntry[]; typed: string };

export type ShareListProps = {
  noun: 'deck' | 'playbook' | 'page';
  owner: SharingOwner;
  // Null when no team directory is set up.
  directory: DirectoryView | null;
  // True while the level keeps everyone on the list out.
  paused: boolean;
  value: ShareListValue;
  onChange(next: ShareListValue): void;
  // A refusal about the list (isShareListError), shown under the field.
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
};

// The people and teams an item is shared with (D26): a count with the owner included, the field, the owner's row,
// then one row each. The deck, playbook and page dialogs all mount it.
export function ShareList({
  noun,
  owner,
  directory,
  paused,
  value,
  onChange,
  error,
  inputRef,
}: ShareListProps) {
  const { people, teams, typed } = value;
  const [notice, setNotice] = useState('');
  // Esc closes the suggestions and keeps what is typed; typing or coming back to the field reopens them.
  const [closed, setClosed] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const listId = useId();

  const query = typed.trim();
  const search = useTeamSearch(
    directory !== null && query !== '' && !query.includes('@') ? query : null,
  );
  const open = !closed && search.teams.length > 0;
  const active = Math.min(highlighted, search.teams.length - 1);
  // With no directory and no team on the list, this reads as a list of people only.
  const withTeams = directory !== null || teams.length > 0;
  const overlap = useTeamOverlap(
    directory === null ? [] : teams.filter((team) => !team.gone).map((team) => team.id),
    people.map((person) => person.email.toLowerCase()),
  );
  const through = (email: string) =>
    directory === null ? undefined : teamOf(teams, overlap, email);

  // A full email still typed is included by Save, so the note counts it.
  const newCount =
    people.filter((person) => person.isNew).length +
    (typedPerson(value, owner.email) === null ? 0 : 1);
  const newTeams = teams.filter((team) => team.isNew).length;
  const emailNote = [
    newCount > 0 && `Saving emails ${countOf(newCount, 'new person', 'new people')}.`,
    newTeams > 0 &&
      `${newTeams === 1 ? "The team isn't" : "Teams aren't"} emailed, so send them the link.`,
  ]
    .filter(Boolean)
    .join(' ');

  const addTeam = (team: TeamRowView) => {
    const known = teams.some((listed) => listed.id === team.id);
    setNotice(known ? `${team.name} is already on the list.` : '');
    onChange({
      ...value,
      typed: '',
      teams: known
        ? teams
        : [
            ...teams,
            {
              ...team,
              access: 'read',
              peopleWhenShared: team.people,
              gone: false,
              isNew: true,
            },
          ],
    });
    inputRef.current?.focus();
  };

  const add = () => {
    const email = typed.trim().toLowerCase();
    if (!FULL_EMAIL.test(email)) {
      if (open) addTeam(search.teams[active]);
      else setClosed(false);
      return;
    }
    const known =
      email === owner.email.toLowerCase() || people.some((p) => p.email.toLowerCase() === email);
    setNotice(known ? `${email} is already on the list.` : '');
    onChange({
      ...value,
      typed: '',
      people: known
        ? people
        : [...people, { email, name: null, avatar: null, access: 'read', isNew: true }],
    });
    inputRef.current?.focus();
  };

  const type = (text: string) => {
    setClosed(false);
    setHighlighted(0);
    if (directory !== null) setNotice('');
    onChange({ ...value, typed: text });
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0 && search.teams.length > 0) {
      event.preventDefault();
      setClosed(false);
      if (open) setHighlighted((active + step + search.teams.length) % search.teams.length);
    } else if (event.key === 'Escape' && !closed && (open || search.status === 'looking')) {
      // Keeps the Esc from the dialog, which the next one closes.
      event.preventDefault();
      setClosed(true);
    }
  };

  const setAccess = (email: string, access: DeckAccessLevel) =>
    onChange({
      ...value,
      people: people.map((person) => (person.email === email ? { ...person, access } : person)),
    });

  const remove = (person: PersonEntry) => {
    const team = through(person.email);
    setNotice(team ? personRemovedNote(person, team) : '');
    onChange({ ...value, people: people.filter((other) => other.email !== person.email) });
    inputRef.current?.focus();
  };

  const setTeamAccess = (id: string, access: DeckAccessLevel) =>
    onChange({
      ...value,
      teams: teams.map((team) => (team.id === id ? { ...team, access } : team)),
    });

  const removeTeam = (removed: TeamEntry) => {
    setNotice(directory === null ? '' : teamRemovedNote(removed, people, overlap));
    onChange({ ...value, teams: teams.filter((team) => team.id !== removed.id) });
    inputRef.current?.focus();
  };

  return (
    <section
      aria-labelledby="sharing-people-heading"
      className="@container grid grid-cols-1 gap-2 px-[18px] pb-3"
    >
      <h3 id="sharing-people-heading" className="text-sm font-semibold text-ink">
        {withTeams ? 'People and teams' : 'People'}{' '}
        <span data-testid="sharing-people-count" className="font-normal text-ink-muted">
          {withTeams ? countOf(people.length + 1, 'person', 'people') : people.length + 1}
          {teams.length > 0 && `, ${countOf(teams.length, 'team')}`}
        </span>
      </h3>
      <PeopleField
        noun={noun}
        value={typed}
        inputRef={inputRef}
        errorId={error ? 'sharing-people-error' : undefined}
        teams={
          directory === null
            ? undefined
            : {
                listId: open ? listId : undefined,
                activeId: open ? optionId(listId, active) : undefined,
                onKeyDown: onSearchKey,
                onReopen: () => setClosed(false),
              }
        }
        onChange={type}
        onAdd={add}
      />
      {search.status === 'looking' && !closed && (
        <p role="status" data-testid="sharing-team-looking" className="text-meta text-ink-muted">
          Looking for teams…
        </p>
      )}
      {search.status === 'failed' && (
        <p role="alert" data-testid="sharing-team-search-error" className="text-meta text-bad">
          Couldn&apos;t look for teams. Try again.
        </p>
      )}
      {search.status === 'done' && search.teams.length === 0 && (
        <p role="status" data-testid="sharing-team-none" className="text-meta text-ink-muted">
          No team matches &quot;{query}&quot;. To add a person, type their full email.
        </p>
      )}
      {open && directory !== null && (
        <TeamSuggestions
          id={listId}
          directoryName={directory.name}
          teams={search.teams}
          added={teams.map((team) => team.id)}
          active={active}
          onPick={addTeam}
        />
      )}
      {notice && (
        <p role="status" data-testid="sharing-person-notice" className="text-meta text-ink-muted">
          {notice}
        </p>
      )}
      {error && (
        <Refusal>
          <b>Not shared.</b>
          <p id="sharing-people-error" role="alert" data-testid="sharing-error">
            {refusalWords(error)}
          </p>
        </Refusal>
      )}
      <ul
        aria-label={`${withTeams ? 'People and teams' : 'People'} on this ${noun}`}
        className="divide-y divide-edge rounded-panel border border-edge"
      >
        <li
          data-testid="sharing-owner"
          className="flex items-center gap-2.5 px-2.5 py-1.5 @max-[14rem]:flex-wrap"
        >
          <Avatar avatar={owner.avatar} testId="sharing-owner-avatar" />
          <div className="min-w-0 flex-1 text-meta @max-[27rem]:wrap-anywhere @max-[14rem]:basis-full @max-[27rem]:[&_*]:whitespace-normal">
            <b className="block truncate text-ink">{owner.name} (you)</b>
            <span className="block truncate text-ink-muted">{owner.email}</span>
          </div>
          <span data-testid="sharing-owner-label" className="text-meta text-ink-muted">
            Owner
          </span>
        </li>
        {teams.map((team) => (
          <TeamRow
            key={team.id}
            team={team}
            directory={directory}
            paused={paused}
            onAccess={(access) => setTeamAccess(team.id, access)}
            onRemove={() => removeTeam(team)}
          />
        ))}
        {people.map((person) => {
          const team = through(person.email);
          return (
            <PersonRow
              key={person.email}
              person={person}
              paused={paused}
              also={team ? alsoNote(team, person.access) : null}
              onAccess={(access) => setAccess(person.email, access)}
              onRemove={() => remove(person)}
            />
          );
        })}
      </ul>
      {emailNote && (
        <p data-testid="sharing-new-note" className="text-meta text-ink-muted">
          {emailNote}
        </p>
      )}
    </section>
  );
}
