import { describe, expect, it } from 'vitest';
import type { PersonEntry } from './PersonRow';
import type { ShareListValue } from './ShareList';
import { isShareListError, shareListRequest } from './shareListRequest';

const OWNER = 'Sam@team.example';
const person = (email: string): PersonEntry => ({
  email,
  name: null,
  avatar: null,
  access: 'write',
  isNew: false,
});
const value = (typed: string, ...emails: string[]): ShareListValue => ({
  people: emails.map(person),
  teams: [
    {
      id: 'grp_Pm4tQx8Vn2Ra',
      name: 'Payments platform',
      access: 'read',
      people: 14,
      peopleWhenShared: 12,
      gone: false,
      isNew: false,
    },
  ],
  typed,
});
const teams = [{ id: 'grp_Pm4tQx8Vn2Ra', access: 'read' }];
const alex = { email: 'alex@team.example', access: 'write' };

describe('shareListRequest', () => {
  it('ShareListRequest_WhenNothingTyped_ShouldSendEachPersonAndTeamWithAccess', () => {
    expect(shareListRequest(value('  ', 'alex@team.example'), OWNER)).toEqual({
      people: [alex],
      teams,
    });
  });

  it('ShareListRequest_WhenAFullEmailIsStillTyped_ShouldAddItAsAViewer', () => {
    expect(
      shareListRequest(value(' Lee@Team.example ', 'alex@team.example'), OWNER)?.people,
    ).toEqual([alex, { email: 'lee@team.example', access: 'read' }]);
  });

  it('ShareListRequest_WhenTheTypedEmailIsListed_ShouldNotAddItTwice', () => {
    expect(
      shareListRequest(value('ALEX@team.example', 'alex@team.example'), OWNER)?.people,
    ).toEqual([alex]);
  });

  it('ShareListRequest_WhenTextIsPartial_ShouldSayNothingCanBeSaved', () => {
    for (const typed of ['ale', 'alex@team', 'Payments'])
      expect(shareListRequest(value(typed), OWNER), typed).toBeNull();
  });

  it('ShareListRequest_WhenTheOwnerIsTypedOrListed_ShouldDropThem', () => {
    expect(shareListRequest(value('sam@team.example', 'sam@team.example'), OWNER)?.people).toEqual(
      [],
    );
  });

  it('IsShareListError_WhenPeopleOrTeams_ShouldBeTrue', () => {
    expect(isShareListError('people: up to 50 people and teams can be on the list')).toBe(true);
    expect(isShareListError('teams: no team directory is set up')).toBe(true);
    expect(isShareListError('This is the only admin.')).toBe(false);
  });
});
