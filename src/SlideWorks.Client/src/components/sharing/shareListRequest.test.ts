import { describe, expect, it } from 'vitest';
import type { PersonEntry } from './PersonRow';
import type { ShareListValue } from './ShareList';
import { isShareListError, shareListRequest, sharesMore } from './shareListRequest';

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

  it('SharesMore_WhenTheSaveLetsSomeoneNewIn_ShouldBeTrueOnlyThen', () => {
    const at = (level: 'private' | 'named' | 'link', ...emails: string[]) => ({
      level,
      people: emails.map(person),
      teams: [],
    });
    expect(sharesMore(at('private'), at('link'))).toBe(true);
    expect(sharesMore(at('named', 'a@t.example'), at('link', 'a@t.example'))).toBe(true);
    expect(sharesMore(at('named', 'a@t.example'), at('named', 'b@t.example'))).toBe(true);
    expect(sharesMore(at('named'), { ...at('named'), teams: value('').teams })).toBe(true);

    expect(sharesMore(at('link'), at('private'))).toBe(false);
    expect(sharesMore(at('named', 'A@t.example'), at('named', 'a@t.example'))).toBe(false);
    expect(sharesMore(at('link', 'a@t.example'), at('named'))).toBe(false);
  });
});
