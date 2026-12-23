import { useEffect, useState } from 'react';
import { api } from '../../../api/client';
import type { ProfileView } from '../../../api/profile';

// True once the person's profile says no agent is connected. The hint it drives is an extra: while the profile is loading,
// or when it can't be read, nothing is claimed either way.
export function useHasNoAgent(): boolean {
  const [none, setNone] = useState(false);
  useEffect(() => {
    let active = true;
    api.get<ProfileView>('/api/me/profile').then(
      (profile) => active && setNone(profile.agents.length === 0),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return none;
}
