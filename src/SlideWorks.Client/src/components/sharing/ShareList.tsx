import { useState, type RefObject } from 'react';
import type { DeckAccessLevel, DirectoryView, SharingOwner } from '../../api/types';
import { Avatar } from '../Avatar';
import { FULL_EMAIL, PeopleField } from './PeopleField';
import { PersonRow, type PersonEntry } from './PersonRow';
import { typedPerson } from './shareListRequest';
import { TeamRow, type TeamEntry } from './TeamRow';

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
  paused,
  value,
  onChange,
  error,
  inputRef,
}: ShareListProps) {
  const { people, teams, typed } = value;
  const [notice, setNotice] = useState('');
  // A full email still typed is included by Save, so the note counts it.
  const newCount =
    people.filter((person) => person.isNew).length +
    (typedPerson(value, owner.email) === null ? 0 : 1);

  const add = () => {
    const email = typed.trim().toLowerCase();
    if (!FULL_EMAIL.test(email)) return;
    const known = email === owner.email.toLowerCase() || people.some((p) => p.email === email);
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

  const setAccess = (email: string, access: DeckAccessLevel) =>
    onChange({
      ...value,
      people: people.map((person) => (person.email === email ? { ...person, access } : person)),
    });

  const remove = (email: string) => {
    setNotice('');
    onChange({ ...value, people: people.filter((person) => person.email !== email) });
    inputRef.current?.focus();
  };

  const setTeamAccess = (id: string, access: DeckAccessLevel) =>
    onChange({
      ...value,
      teams: teams.map((team) => (team.id === id ? { ...team, access } : team)),
    });

  const removeTeam = (id: string) => {
    setNotice('');
    onChange({ ...value, teams: teams.filter((team) => team.id !== id) });
    inputRef.current?.focus();
  };

  return (
    <section aria-labelledby="sharing-people-heading" className="grid gap-2 px-[18px] pb-3">
      <h3 id="sharing-people-heading" className="text-sm font-semibold text-ink">
        People{' '}
        <span data-testid="sharing-people-count" className="font-normal text-ink-muted">
          {people.length + 1}
        </span>
      </h3>
      <PeopleField
        noun={noun}
        value={typed}
        inputRef={inputRef}
        errorId={error ? 'sharing-people-error' : undefined}
        onChange={(text) => onChange({ ...value, typed: text })}
        onAdd={add}
      />
      {notice && (
        <p role="status" data-testid="sharing-person-notice" className="text-meta text-ink-muted">
          {notice}
        </p>
      )}
      {error && (
        <p
          id="sharing-people-error"
          role="alert"
          data-testid="sharing-error"
          className="text-meta text-bad"
        >
          {error}
        </p>
      )}
      <ul aria-label={`People on this ${noun}`} className="divide-y divide-edge">
        <li data-testid="sharing-owner" className="flex items-center gap-2.5 py-1.5">
          <Avatar avatar={owner.avatar} testId="sharing-owner-avatar" />
          <div className="min-w-0 flex-1 text-meta">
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
            onAccess={(access) => setTeamAccess(team.id, access)}
            onRemove={() => removeTeam(team.id)}
          />
        ))}
        {people.map((person) => (
          <PersonRow
            key={person.email}
            person={person}
            paused={paused}
            onAccess={(access) => setAccess(person.email, access)}
            onRemove={() => remove(person.email)}
          />
        ))}
      </ul>
      {newCount > 0 && (
        <p data-testid="sharing-new-note" className="text-meta text-ink-muted">
          Saving emails {newCount} new {newCount === 1 ? 'person' : 'people'}.
        </p>
      )}
    </section>
  );
}
