import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { AvatarView, MeView, SignInOptionsView } from '../api/types';
import { SECTIONS, sectionName } from '../sections';
import { Avatar } from './Avatar';
import { askAgain, askToLeave } from './unsaved/askToLeave';
import { NARROW_QUERY } from './useNarrowScreen';

const PROFILE_SAVED = 'slideworks:profile-saved';

type ProfileSaved = { name: string; avatar: AvatarView };

// The profile page tells the menu when the person saved a new name or picture, so the top bar shows it without a reload.
export function announceProfileSaved(name: string, avatar: AvatarView): void {
  window.dispatchEvent(new CustomEvent<ProfileSaved>(PROFILE_SAVED, { detail: { name, avatar } }));
}

// The name and email are cut to one line, except on a phone, where they wrap.
const LINE =
  'truncate max-sm:whitespace-normal max-sm:wrap-anywhere pointer-coarse:whitespace-normal pointer-coarse:wrap-anywhere';

const ROW =
  'flex w-full min-w-0 items-center gap-2 wrap-anywhere max-md:flex-wrap rounded-md px-2.5 py-2 text-left text-meta font-medium text-ink no-underline hover:bg-panel-2 focus:bg-accent-soft focus:text-accent-dark max-md:min-h-11 pointer-coarse:min-h-11 aria-[current=page]:font-bold';

// The signed-in person's initials in the top bar. Opening it shows who is signed
// in and a list: Profile, People (admin) for admins, and Sign out, which ends the cookie
// session (POST /api/signout) and goes to /signin. Opening moves focus to the first item; Escape closes it and
// returns focus to the button; a click outside, tabbing out of it or going to another page closes it.
// Sign out asks first when there is unsaved text, and the menu opens again if the call fails.
// On a phone (`narrow`) it is the app's one menu button: the sections and Admin come first.
export function UserMenu({ me: loaded, narrow = false }: { me: MeView; narrow?: boolean }) {
  const [saved, setSaved] = useState<ProfileSaved | null>(null);
  const me = saved === null ? loaded : { ...loaded, ...saved };
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { key, pathname } = useLocation();
  const [openedAt, setOpenedAt] = useState(key);
  if (openedAt !== key) {
    setOpenedAt(key);
    setOpen(false);
  }
  const [failed, setFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const showFailure = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const [signInOptions, setSignInOptions] = useState<SignInOptionsView | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);
  const signOutRef = useRef<HTMLButtonElement>(null);

  const proxySignIn = signInOptions?.proxy === true;
  const proxySignOutUrl = signInOptions?.signOutUrl ?? null;
  const showSignOut = signInOptions === null || !proxySignIn || proxySignOutUrl !== null;

  useEffect(() => {
    const onSaved = (event: Event) => setSaved((event as CustomEvent<ProfileSaved>).detail);
    window.addEventListener(PROFILE_SAVED, onSaved);
    return () => window.removeEventListener(PROFILE_SAVED, onSaved);
  }, []);

  useEffect(() => {
    api.get<SignInOptionsView>('/api/signin/options').then(
      (options) => setSignInOptions(options),
      () => {},
    );
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    firstItemRef.current?.focus();
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    // Turning a phone past the breakpoint redraws the list under the focused item, so the menu closes.
    function closeOnLayoutChange() {
      setOpen(false);
      buttonRef.current?.focus();
    }
    const layout = window.matchMedia(NARROW_QUERY);
    layout.addEventListener('change', closeOnLayoutChange);
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => {
      layout.removeEventListener('change', closeOnLayoutChange);
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
    };
  }, [open]);

  // After the effect above, which focuses the first item when the menu opens.
  useEffect(() => {
    if (!open || !failed || !showFailure.current) return;
    showFailure.current = false;
    signOutRef.current?.focus();
    errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, failed]);

  function measure() {
    const panel = panelRef.current;
    if (panel === null) return;
    setMoreBelow(panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1);
  }

  // What the menu holds, its size and the text size can all change while it is open.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (panel === null) return;
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    for (const child of panel.children) observer.observe(child);
    return () => observer.disconnect();
  }, [open, narrow, showSignOut, failed, me.isAdmin]);

  function closeOnEscape(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  }

  // Focus moving to something outside the menu (Tab past the last item) closes it.
  // A null target is a click on something that can't take focus; the outside-click
  // listener decides that one, so a click on the panel's text keeps it open.
  function closeOnFocusLeaving(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next instanceof Node && !rootRef.current?.contains(next)) {
      setOpen(false);
    }
  }

  // The button keeps focus after a menu link, which would otherwise drop it on the body.
  function follow() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  const waiting = me.isAdmin ? me.pendingRequests : 0;
  const menuLabel =
    waiting > 0 ? `Menu, ${waiting} pending ${waiting === 1 ? 'request' : 'requests'}` : 'Menu';

  async function signOut() {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setFailed(false);
    // The question takes the focus, which closes the menu and takes this button with it.
    if (!(await askToLeave())) {
      signingOutRef.current = false;
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (!rootRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    setSigningOut(true);
    try {
      await api.post('/api/signout');
      if (proxySignIn && proxySignOutUrl !== null) {
        window.location.assign(proxySignOutUrl);
      } else {
        navigate('/signin', { replace: true });
        // A page with text typed since the question can hold the person here: Sign out works again.
        signingOutRef.current = false;
        setSigningOut(false);
      }
    } catch {
      askAgain();
      signingOutRef.current = false;
      setSigningOut(false);
      showFailure.current = true;
      setFailed(true);
      setOpen(true);
    }
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={closeOnEscape} onBlur={closeOnFocusLeaving}>
      <button
        ref={buttonRef}
        type="button"
        title={narrow ? undefined : me.name}
        aria-label={narrow ? menuLabel : `Account: ${me.name}`}
        aria-expanded={open}
        data-testid="user-menu-button"
        onClick={() => setOpen((value) => !value)}
        className={
          narrow
            ? 'relative flex size-11 items-center justify-center rounded-panel border border-edge-strong text-ink'
            : 'tap rounded-full'
        }
      >
        {narrow ? (
          <>
            <svg aria-hidden viewBox="0 0 20 20" className="size-5" stroke="currentColor">
              <path d="M3 5h14M3 10h14M3 15h14" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {waiting > 0 && (
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 rounded-full bg-accent px-1.5 font-mono text-[11px] leading-4 text-white"
              >
                {waiting}
              </span>
            )}
          </>
        ) : (
          <Avatar avatar={me.avatar} testId="user-menu-avatar" />
        )}
      </button>
      {open && (
        <div
          ref={panelRef}
          data-testid="user-menu-panel"
          onScroll={measure}
          className="absolute right-0 mt-2 grid max-h-[calc(100dvh-5rem)] w-64 max-w-[calc(100vw-2rem)] scroll-pb-9 grid-cols-1 gap-0.5 overflow-x-hidden overflow-y-auto rounded-panel border border-edge bg-panel p-1.5 shadow-lg pointer-coarse:sideways:w-96 pointer-coarse:sideways:gap-0 pointer-coarse:sideways:py-1"
        >
          <div className="mb-1 flex items-center gap-2.5 border-b border-edge px-2.5 pt-1.5 pb-3 pointer-coarse:sideways:mb-0 pointer-coarse:sideways:pt-0 pointer-coarse:sideways:pb-1">
            <Avatar avatar={me.avatar} testId="user-menu-header-avatar" />
            <div className="grid min-w-0">
              <span className={`${LINE} text-meta font-semibold text-ink`}>{me.name}</span>
              <span className={`${LINE} text-meta text-ink-muted`}>{me.email}</span>
            </div>
          </div>
          {narrow && (
            <nav
              aria-label="Sections"
              className="mb-1 grid gap-0.5 border-b border-edge pb-1 pointer-coarse:sideways:mb-0 pointer-coarse:sideways:gap-0 pointer-coarse:sideways:pb-0"
            >
              {SECTIONS.map(({ to, label }, index) => (
                <Link
                  key={to}
                  ref={index === 0 ? firstItemRef : undefined}
                  to={to}
                  aria-current={sectionName(pathname) === label ? 'page' : undefined}
                  className={`${ROW} aria-[current=page]:bg-panel-2`}
                  onClick={follow}
                >
                  {label}
                </Link>
              ))}
              {me.isAdmin && (
                <Link
                  to="/admin/users"
                  data-testid="admin-link"
                  aria-current={sectionName(pathname) === 'Admin' ? 'page' : undefined}
                  className={`${ROW} aria-[current=page]:bg-panel-2`}
                  onClick={follow}
                >
                  Admin
                  {waiting > 0 && (
                    <span className="rounded-full bg-warn-soft px-2 text-xs text-warn">
                      {waiting} waiting
                    </span>
                  )}
                </Link>
              )}
            </nav>
          )}
          <Link
            ref={narrow ? undefined : firstItemRef}
            to="/profile"
            aria-current={sectionName(pathname) === 'Profile' ? 'page' : undefined}
            className={ROW}
            data-testid="user-menu-profile"
            onClick={follow}
          >
            Profile
          </Link>
          {!narrow && me.isAdmin && (
            <Link to="/admin/users" className={ROW} data-testid="user-menu-people" onClick={follow}>
              People (admin)
            </Link>
          )}
          {showSignOut && (
            <button
              ref={signOutRef}
              type="button"
              className={`${ROW} aria-disabled:opacity-50`}
              data-testid="user-menu-signout"
              aria-busy={signingOut}
              aria-disabled={signingOut}
              onClick={signOut}
            >
              Sign out
            </button>
          )}
          {failed && (
            <p
              ref={errorRef}
              role="alert"
              data-testid="user-menu-error"
              className="px-2.5 text-meta text-ink-muted"
            >
              Couldn’t sign out. Try again.
            </p>
          )}
          {moreBelow && (
            <div
              aria-hidden
              data-fade=""
              className="pointer-events-none sticky -bottom-1.5 -mt-9 hidden h-9 bg-linear-to-t from-panel to-transparent max-sm:block pointer-coarse:block pointer-coarse:sideways:-bottom-1"
            />
          )}
        </div>
      )}
    </div>
  );
}
