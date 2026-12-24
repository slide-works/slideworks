// Teams for people sharing (contract C7). Any approved person may call these.
import { api } from './client';
import type { TeamOverlapRequest, TeamOverlapView, TeamPeopleView, TeamSearchView } from './types';

const root = '/api/teams';

export const searchTeams = (query: string) =>
  api.get<TeamSearchView>(`${root}?${new URLSearchParams({ query })}`);
export const getTeamPeople = (id: string) =>
  api.get<TeamPeopleView>(`${root}/${encodeURIComponent(id)}/people`);
export const getTeamOverlap = (request: TeamOverlapRequest) =>
  api.post<TeamOverlapView>(`${root}/overlap`, request);
