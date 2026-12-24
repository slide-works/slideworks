import { useEffect, useState } from 'react';
import { searchTeams } from '../../api/teams';
import type { TeamRowView } from '../../api/types';

// How long typing pauses before the teams are asked for.
const SEARCH_DELAY_MS = 200;

export type TeamSearch = {
  status: 'idle' | 'looking' | 'failed' | 'done';
  teams: TeamRowView[];
};

type Answer = { query: string; teams: TeamRowView[] | null };

// The teams whose name matches what is typed; null asks nothing. Only the answer to the newest text is used: an
// older one that lands later is dropped.
export function useTeamSearch(query: string | null): TeamSearch {
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (query === null) return;
    let newest = true;
    const timer = setTimeout(() => {
      searchTeams(query).then(
        (view) => newest && setAnswer({ query, teams: view.teams }),
        () => newest && setAnswer({ query, teams: null }),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      newest = false;
      clearTimeout(timer);
    };
  }, [query]);

  if (query === null) return { status: 'idle', teams: [] };
  if (answer?.query !== query) return { status: 'looking', teams: [] };
  if (answer.teams === null) return { status: 'failed', teams: [] };
  return { status: 'done', teams: answer.teams };
}
