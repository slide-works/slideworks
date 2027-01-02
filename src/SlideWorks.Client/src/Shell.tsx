import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { api } from './api/client';
import type { MeView } from './api/types';
import { AdminLink } from './components/AdminLink';
import { Brand } from './components/Brand';
import { UserMenu } from './components/UserMenu';
import { useNarrowScreen } from './components/useNarrowScreen';
import { SECTIONS, sectionName } from './sections';
import { UsageNotice } from './usage/UsageNotice';

// The layout every signed-in page renders inside: the top bar, then the routed page.
export function Shell({ me }: { me: MeView }) {
  const sentBrowserZone = useRef(false);
  const narrow = useNarrowScreen();
  const { pathname } = useLocation();
  const section = sectionName(pathname);
  // A person with no time zone saved gets the browser's, once; it only fills an empty zone (fromBrowser), so a zone
  // picked on another device is never overwritten. A failed fill is silent: the zone stays empty and dates read UTC.
  useEffect(() => {
    if (me.access !== 'approved' || me.timeZone !== null || sentBrowserZone.current) return;
    sentBrowserZone.current = true;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    api.put('/api/me/time-zone', { timeZone, fromBrowser: true }).catch(() => undefined);
  }, [me.access, me.timeZone]);

  return (
    <div data-testid="app-shell">
      <header data-app-header="" className="sticky top-0 z-10 border-b border-edge bg-panel">
        {/* The wide bar wraps when large text leaves no room for it. The narrow one stays one line and cuts the name. */}
        <div
          className={`@container/bar mx-auto flex w-full max-w-6xl items-center gap-4 px-4 py-3 sm:px-6 ${narrow ? '' : 'flex-wrap'}`}
        >
          <Link
            to="/decks"
            className="flex items-center gap-2 text-ink no-underline pointer-coarse:min-h-11 pointer-coarse:min-w-[44px]"
          >
            <Brand />
          </Link>
          {narrow ? (
            section !== '' && (
              <span
                data-testid="shell-section"
                className="min-w-0 truncate border-l border-edge pl-3 text-meta font-medium text-ink-muted"
              >
                {section}
              </span>
            )
          ) : (
            <>
              <nav className="flex flex-wrap gap-1">
                {SECTIONS.map(({ to, label }) => (
                  <Link
                    key={to}
                    to={to}
                    aria-current={section === label ? 'page' : undefined}
                    className={`tap rounded-md px-2.5 py-1 text-meta font-medium no-underline ${section === label ? 'bg-panel-2 text-ink' : 'text-ink-muted hover:bg-panel-2 hover:text-ink'}`}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
              <AdminLink me={me} />
            </>
          )}
          <div data-testid="user-menu" className="ml-auto">
            <UserMenu me={me} narrow={narrow} />
          </div>
        </div>
      </header>
      {me.usageNotice && <UsageNotice />}
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
