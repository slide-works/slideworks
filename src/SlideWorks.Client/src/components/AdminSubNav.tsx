import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { api } from '../api/client';
import type { MeView } from '../api/types';

const LINK =
  'rounded-md border px-2.5 py-1 text-meta font-medium no-underline aria-[current=page]:border-edge aria-[current=page]:bg-panel aria-[current=page]:font-semibold aria-[current=page]:text-ink';

// The row at the top of every admin page (SW-943 D7): People · Translations · Team directory, the current one marked. People carries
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

  return (
    <nav aria-label="Admin" className="flex flex-wrap items-center gap-1">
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
    </nav>
  );
}
