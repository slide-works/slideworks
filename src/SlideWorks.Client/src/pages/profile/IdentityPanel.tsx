import { useState } from 'react';
import type { ProfileIdentity } from '../../api/profile';
import { NameColourForm } from './NameColourForm';
import { PanelHeader } from './PanelHeader';
import { PhotoControl } from './PhotoControl';

// The Identity panel: the one avatar with its photo buttons, beside the name and colour fields. It holds the saved
// identity, which both write: the photo at once, the name and colour on Save (D28).
export function IdentityPanel({ identity: initial }: { identity: ProfileIdentity }) {
  const [identity, setIdentity] = useState(initial);
  return (
    <section
      data-testid="profile-identity-panel"
      aria-labelledby="profile-identity-title"
      className="panel grid grid-cols-1 overflow-hidden"
    >
      <PanelHeader id="profile-identity-title" title="Identity" />
      <NameColourForm identity={identity} onSaved={setIdentity}>
        <PhotoControl identity={identity} onChange={setIdentity} />
      </NameColourForm>
    </section>
  );
}
