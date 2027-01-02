import type { SharingPersonUpdate, SharingTeamUpdate, SharingView } from '../../api/types';
import { FULL_EMAIL } from './PeopleField';
import type { ShareListValue } from './ShareList';

// The server's 400 messages start with the field they're about. These two belong to the share list.
export function isShareListError(message: string): boolean {
  return message.startsWith('people:') || message.startsWith('teams:');
}

// A refusal as a person reads it: the server's sentence without the field name it starts with.
export function refusalWords(message: string): string {
  const words = message.replace(/^(people|teams|viewers|level): /, '');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Whether anyone but the owner is on the list, or would be once Save runs.
export function hasOthers(value: ShareListValue, ownerEmail: string): boolean {
  return value.people.length + value.teams.length > 0 || typedPerson(value, ownerEmail) !== null;
}

// The person Save would add for what is still typed: a full address that isn't the owner's or already listed.
export function typedPerson(value: ShareListValue, ownerEmail: string): string | null {
  const typed = value.typed.trim().toLowerCase();
  return FULL_EMAIL.test(typed) &&
    typed !== ownerEmail.toLowerCase() &&
    !value.people.some((person) => person.email.toLowerCase() === typed)
    ? typed
    : null;
}

// The people and teams a Save sends, with a full email still typed added as a viewer and the owner left out. Null
// means what is typed isn't a full email: focus the field and don't save.
export function shareListRequest(
  value: ShareListValue,
  ownerEmail: string,
): { people: SharingPersonUpdate[]; teams: SharingTeamUpdate[] } | null {
  const typed = value.typed.trim();
  if (typed !== '' && !FULL_EMAIL.test(typed)) return null;
  const added = typedPerson(value, ownerEmail);
  const people = value.people
    .filter((person) => person.email.toLowerCase() !== ownerEmail.toLowerCase())
    .map(({ email, access }) => ({ email, access }));
  return {
    people: added === null ? people : [...people, { email: added, access: 'read' }],
    teams: value.teams.map(({ id, access }) => ({ id, access })),
  };
}

// Whether a save opened the deck to someone new: it is no longer private, its link now works, or a person or team joined
// the list. Taking someone off or changing what they may do is not a new share.
export function sharesMore(
  before: Pick<SharingView, 'level' | 'people' | 'teams'>,
  after: Pick<SharingView, 'level' | 'people' | 'teams'>,
): boolean {
  if (after.level === 'private') return false;
  if (before.level === 'private' || (after.level === 'link' && before.level !== 'link'))
    return true;
  const people = new Set(before.people.map(({ email }) => email.toLowerCase()));
  const teams = new Set(before.teams.map(({ id }) => id));
  return (
    after.people.some(({ email }) => !people.has(email.toLowerCase())) ||
    after.teams.some(({ id }) => !teams.has(id))
  );
}
