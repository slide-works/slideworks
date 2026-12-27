import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { getCounts } from './api';
import { PLAYBOOKS_TEST_IDS } from './testIds';
import type { PlaybookCountsView } from './types';

// The selected tab is a white bordered card, as in the admin pages' row.
const TAB = 'rounded-md border px-3 py-1.5 text-meta font-medium no-underline pointer-coarse:py-3';
const tabClass = ({ isActive }: { isActive: boolean }) =>
  `${TAB} ${isActive ? 'border-edge bg-panel font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`;

// The Playbooks and Pages tabs over the library (D9), then whichever of the two is open. NavLink puts aria-current on the
// active tab.
export function PlaybooksLayout() {
  const counts = useCounts();
  const badge = (tab: keyof PlaybookCountsView) =>
    counts && (
      <span
        data-testid={PLAYBOOKS_TEST_IDS.tabCount(tab)}
        className="ml-0.5 rounded-full bg-panel-2 px-1.5 text-xs font-medium text-ink-muted"
      >
        {counts[tab]}
      </span>
    );
  return (
    <div className="grid grid-cols-1 gap-4">
      <nav aria-label="Playbooks" className="flex flex-wrap gap-1">
        <NavLink to="/playbooks" end className={tabClass}>
          Playbooks {badge('playbooks')}
        </NavLink>
        <NavLink to="/playbooks/pages" className={tabClass}>
          Pages {badge('pages')}
        </NavLink>
      </nav>
      <Outlet />
    </div>
  );
}

// Read again on each move in the area, after a save, a duplicate or a delete. A failure leaves the
// tabs without numbers: they are only a hint.
function useCounts(): PlaybookCountsView | null {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<PlaybookCountsView | null>(null);
  useEffect(() => {
    let current = true;
    getCounts().then(
      (next) => current && setCounts(next),
      () => current && setCounts(null),
    );
    return () => {
      current = false;
    };
  }, [pathname]);
  return counts;
}
