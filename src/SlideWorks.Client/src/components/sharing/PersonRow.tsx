import type { AvatarView, DeckAccessLevel } from '../../api/types';
import { Avatar } from '../Avatar';
import { RowControls } from './RowControls';

export type PersonEntry = {
  email: string;
  name: string | null;
  avatar: AvatarView | null;
  access: DeckAccessLevel;
  isNew: boolean;
};

type PersonRowProps = {
  person: PersonEntry;
  paused: boolean;
  // What the row says when they are also on a listed team.
  also: string | null;
  onAccess(access: DeckAccessLevel): void;
  onRemove(): void;
};

// One person on the list: their name and avatar when they have an account, else the bare email (D24), with
// an access select and Remove. Each control's name includes the email.
export function PersonRow({ person, paused, also, onAccess, onRemove }: PersonRowProps) {
  return (
    <li
      data-testid="sharing-person"
      className="flex items-center gap-2.5 px-2.5 py-1.5 @max-[430px]:flex-wrap"
    >
      <span className={`flex shrink-0 ${paused ? 'opacity-60' : ''}`}>
        {person.avatar ? (
          <Avatar avatar={person.avatar} testId="sharing-person-avatar" />
        ) : (
          <NoAvatar />
        )}
      </span>
      <div
        className={`min-w-0 flex-1 text-meta ${paused ? 'opacity-60' : ''} @max-[430px]:basis-[60%] @max-[430px]:[overflow-wrap:anywhere] @max-[430px]:[&_*]:whitespace-normal`}
      >
        {person.name !== null ? (
          <>
            <b data-testid="sharing-person-name" className="block truncate text-ink">
              {person.name}
            </b>
            <span data-testid="sharing-person-email" className="block truncate text-ink-muted">
              {person.email}
            </span>
          </>
        ) : (
          <span data-testid="sharing-person-email" className="block truncate text-ink">
            {person.email}
          </span>
        )}
        {also !== null && (
          <span data-testid="sharing-person-also" className="block text-accent-dark">
            {also}
          </span>
        )}
      </div>
      <RowControls
        testId="sharing-person"
        name={person.email}
        isNew={person.isNew}
        paused={paused}
        access={person.access}
        onAccess={onAccess}
        onRemove={onRemove}
      />
    </li>
  );
}

// Someone with no account yet has no avatar (D24), so a plain person mark stands in.
function NoAvatar() {
  return (
    <span
      aria-hidden
      data-testid="sharing-person-no-avatar"
      className="grid h-7 w-7 place-items-center rounded-full bg-panel-2 text-ink-muted"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="currentColor">
        <circle cx="8" cy="5" r="3" />
        <path d="M2.5 14c0-3 2.4-4.6 5.5-4.6s5.5 1.6 5.5 4.6z" />
      </svg>
    </span>
  );
}
