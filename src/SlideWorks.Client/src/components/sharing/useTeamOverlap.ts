import { useEffect, useState } from 'react';
import { getTeamOverlap } from '../../api/teams';
import type { TeamOverlapView } from '../../api/types';

// The most teams, or emails, one overlap request takes.
const PER_REQUEST = 50;

const chunks = (all: string[]) =>
  Array.from({ length: Math.ceil(all.length / PER_REQUEST) }, (_, i) =>
    all.slice(i * PER_REQUEST, (i + 1) * PER_REQUEST),
  );

// Which of the listed emails are on which of the listed teams, asked again whenever either list changes. The pairs may
// still name someone just removed, so read them against the lists as they are now. A failed request leaves no pairs:
// the rows then say nothing about teams.
export function useTeamOverlap(teams: string[], emails: string[]): TeamOverlapView['overlap'] {
  const [overlap, setOverlap] = useState<TeamOverlapView['overlap']>([]);
  const asked = JSON.stringify({ teams: [...teams].sort(), emails: [...emails].sort() });

  useEffect(() => {
    const lists = JSON.parse(asked) as { teams: string[]; emails: string[] };
    let newest = true;
    const requests = chunks(lists.teams).flatMap((someTeams) =>
      chunks(lists.emails).map((someEmails) =>
        getTeamOverlap({ teams: someTeams, emails: someEmails }),
      ),
    );
    Promise.all(requests).then(
      (views) => newest && setOverlap(views.flatMap((view) => view.overlap)),
      () => newest && setOverlap([]),
    );
    return () => {
      newest = false;
    };
  }, [asked]);

  return overlap;
}
