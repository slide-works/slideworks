import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { me } from '../../../test-support/fixtures/screens';
import { LocationProbe } from '../../../test-support/LocationProbe';
import { UserMenu } from '../../UserMenu';
import { useLeaveGuard } from '../useLeaveGuard';

// Component tests only: the user menu on a page at "/edit" that guards one text box, as an editor does.
export function SignOutHarness() {
  const { pathname } = useLocation();
  return <LocationProbe>{pathname === '/edit' && <Editor />}</LocationProbe>;
}

function Editor() {
  const [typed, setTyped] = useState('');
  const { dialog } = useLeaveGuard({ unsaved: typed !== '', what: 'playbook' });
  return (
    <div className="flex justify-end gap-2 p-4">
      <input aria-label="Name" value={typed} onChange={(event) => setTyped(event.target.value)} />
      <UserMenu me={me} narrow />
      {dialog}
    </div>
  );
}
