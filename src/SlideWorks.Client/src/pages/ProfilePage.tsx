import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { ProfileView } from '../api/profile';
import { AgentsPanel } from './profile/AgentsPanel';
import { DevicesPanel } from './profile/DevicesPanel';
import { IdentityPanel } from './profile/IdentityPanel';
import { PanelHeader } from './profile/PanelHeader';
import { TimeZoneField } from './profile/TimeZoneField';

type State =
  | { kind: 'loading' }
  | { kind: 'loaded'; profile: ProfileView }
  | { kind: 'failed'; message: string };

const UNREACHABLE = "Can't reach SlideWorks";

// /profile: the signed-in person's profile, from one GET /api/me/profile. Four panels: Identity (name, colour,
// photo), Account (time zone, access, the admin link), Connected agents and, beside it, Signed-in devices. The Account
// panel's access and admin link are read-only facts.
export function ProfilePage() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    api.get<ProfileView>('/api/me/profile').then(
      (profile) => active && setState({ kind: 'loaded', profile }),
      (error: unknown) =>
        active &&
        setState({
          kind: 'failed',
          message: error instanceof ApiError ? error.message : UNREACHABLE,
        }),
    );
    return () => {
      active = false;
    };
  }, []);

  if (state.kind === 'failed') {
    return (
      <section data-testid="profile-page" className="grid gap-3">
        <h2 className="text-lg font-bold tracking-tight text-ink">Profile</h2>
        <p role="alert" data-testid="profile-error" className="panel px-4 py-3 text-meta text-bad">
          {state.message}
        </p>
      </section>
    );
  }
  const profile = state.kind === 'loaded' ? state.profile : null;
  return (
    <section data-testid="profile-page" className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-ink">Your profile</h2>
        <p className="text-meta text-ink-muted">
          Your name and picture show wherever your work does: the menu, deck activity and share
          dialogs.
        </p>
      </div>
      {profile && (
        <>
          <IdentityPanel identity={profile.identity} />
          <section
            data-testid="profile-account-panel"
            aria-labelledby="profile-account-title"
            className="panel grid grid-cols-1 overflow-hidden"
          >
            <PanelHeader id="profile-account-title" title="Account" />
            <div className="grid grid-cols-1 items-start gap-4 p-4 sm:grid-cols-2">
              <TimeZoneField account={profile.account} />
              <div className="grid justify-items-start gap-1">
                <span className="text-meta font-medium text-ink">Access</span>
                <span data-testid="profile-access" className="flex flex-wrap gap-1.5">
                  <span className="pill pill-ok">Approved</span>
                  {profile.account.isAdmin && <span className="pill pill-accent">Admin</span>}
                </span>
                {profile.account.isAdmin && (
                  <Link
                    to={profile.account.adminUrl}
                    data-testid="profile-admin-link"
                    className="tap gap-1 text-meta font-medium text-accent"
                  >
                    Manage people <span aria-hidden>→</span>
                  </Link>
                )}
              </div>
            </div>
          </section>
          <AgentsPanel agents={profile.agents} mcpUrl={profile.mcpUrl} />
          <DevicesPanel devices={profile.devices} />
        </>
      )}
    </section>
  );
}
