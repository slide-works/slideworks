import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { api } from '../api/client';
import type { MeView } from '../api/types';

const LINK =
  'shrink-0 whitespace-nowrap rounded-md border px-2.5 py-1 text-meta font-medium no-underline pointer-coarse:py-3 aria-[current=page]:border-edge aria-[current=page]:bg-panel aria-[current=page]:font-semibold aria-[current=page]:text-ink';

// The row at the top of every admin page (SW-943 D7): People · Translations · Team directory · Backups · Usage counts, the current one marked. People carries
// the count of waiting requests from GET /api/me, as the top bar's Admin link does.
export function AdminSubNav() {
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    let active = true;
    // A failed read leaves the count off; the people page itself says how many are waiting.
    api.get<MeView>('/api/me').then(
      (me) => active && setWaiting(me.pendingRequests),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  const rowRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // On a phone the row scrolls sideways: bring the current link into it, without moving the page. Again when a link grows,
  // as when the count or the web font arrives, or the row narrows, as when the phone is turned.
  useLayoutEffect(() => {
    const row = rowRef.current!;
    const bring = () => {
      const link = row.querySelector('[aria-current="page"]');
      if (link === null) return;
      const seen = row.getBoundingClientRect();
      const box = link.getBoundingClientRect();
      if (box.right > seen.right) row.scrollLeft += box.right - seen.right + 2;
      else if (box.left < seen.left) row.scrollLeft -= seen.left - box.left + 2;
    };
    const observer = new ResizeObserver(bring);
    for (const part of [row, ...row.children]) observer.observe(part);
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <nav
      ref={rowRef}
      aria-label="Admin"
      className="flex min-w-0 flex-wrap items-center gap-1 max-sm:-my-0.5 max-sm:-ml-0.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:p-0.5 pointer-coarse:-my-0.5 pointer-coarse:-ml-0.5 pointer-coarse:flex-nowrap pointer-coarse:overflow-x-auto pointer-coarse:p-0.5"
    >
      <span className="mr-1.5 text-[11px] font-semibold tracking-widest text-ink-faint uppercase">
        Admin
      </span>
      <NavLink to="/admin/users" end className={`${LINK} border-transparent text-ink-muted`}>
        People{' '}
        {waiting > 0 && (
          <span className="rounded-full bg-warn-soft px-1.5 font-mono text-[11px] text-warn">
            ({waiting} waiting)
          </span>
        )}
      </NavLink>
      <NavLink to="/admin/translations" end className={`${LINK} border-transparent text-ink-muted`}>
        Translations
      </NavLink>
      <NavLink to="/admin/directory" end className={`${LINK} border-transparent text-ink-muted`}>
        Team directory
      </NavLink>
      <NavLink to="/admin/backups" end className={`${LINK} border-transparent text-ink-muted`}>
        Backups
      </NavLink>
      <NavLink to="/admin/usage" end className={`${LINK} border-transparent text-ink-muted`}>
        Usage counts
      </NavLink>
    </nav>
  );
}
