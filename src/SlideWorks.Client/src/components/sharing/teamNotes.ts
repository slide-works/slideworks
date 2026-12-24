import type { DeckAccessLevel, TeamOverlapView } from '../../api/types';
import { accessLabel } from '../../pages/deck/accessLabel';
import type { PersonEntry } from './PersonRow';
import type { TeamEntry } from './TeamRow';

type Overlap = TeamOverlapView['overlap'];

const isOn = (overlap: Overlap, team: TeamEntry, email: string) =>
  overlap.some((pair) => pair.team === team.id && pair.email === email.toLowerCase());

// The listed team that gives this email the most, if any does. A gone team gives nothing.
export function teamOf(teams: TeamEntry[], overlap: Overlap, email: string): TeamEntry | undefined {
  const mine = teams.filter((team) => !team.gone && isOn(overlap, team, email));
  return mine.find((team) => team.access === 'write') ?? mine[0];
}

// What a person's row says when they are also on a listed team.
export function alsoNote(team: TeamEntry, access: DeckAccessLevel): string {
  if (team.access === access) return `Also in ${team.name}`;
  return team.access === 'write'
    ? `Can edit through ${team.name}`
    : `Also in ${team.name}. Keeps Can edit.`;
}

// Said after removing a person who still gets in through a team.
export function personRemovedNote(person: PersonEntry, team: TeamEntry): string {
  return `${person.name ?? person.email} is still in ${team.name}, so they keep ${accessLabel(team.access)}.`;
}

// Said after removing a team that someone added by email is on; empty when nobody is.
export function teamRemovedNote(team: TeamEntry, people: PersonEntry[], overlap: Overlap): string {
  const stays = people.find((person) => isOn(overlap, team, person.email));
  return stays
    ? `${team.name} removed. ${stays.name ?? stays.email} was also added by email and keeps ${accessLabel(stays.access)}.`
    : '';
}
