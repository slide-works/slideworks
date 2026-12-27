import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { HistoryButtons } from '../../../test-support/HistoryButtons';
import { LocationProbe } from '../../../test-support/LocationProbe';
import { askAgain, askToLeave } from '../askToLeave';
import { useLeaveGuard } from '../useLeaveGuard';

// Component tests only. "/" links to an editor at "/edit", which guards one text box. A spec moves the harness from
// outside an open dialog with window events: harness:go (a navigation the app makes), harness:saved, harness:saving,
// harness:askagain (a caller's move failed), harness:unmount and harness:mount.
export function LeaveHarness() {
  const [answers, setAnswers] = useState<string[]>([]);
  const [gone, setGone] = useState(false);
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const go = (event: Event) => void navigate((event as CustomEvent<string>).detail);
    const unmount = () => setGone(true);
    const remount = () => setGone(false);
    window.addEventListener('harness:go', go);
    window.addEventListener('harness:unmount', unmount);
    window.addEventListener('harness:mount', remount);
    window.addEventListener('harness:askagain', askAgain);
    return () => {
      window.removeEventListener('harness:go', go);
      window.removeEventListener('harness:unmount', unmount);
      window.removeEventListener('harness:mount', remount);
      window.removeEventListener('harness:askagain', askAgain);
    };
  }, [navigate]);
  return (
    <LocationProbe>
      <HistoryButtons />
      {pathname === '/edit' && !gone ? (
        <Editor onAnswer={(leave) => setAnswers((all) => [...all, String(leave)])} />
      ) : (
        <Link to="/edit">Open the editor</Link>
      )}
      <output data-testid="answers">{answers.join(' ')}</output>
      <output data-testid="state">{JSON.stringify(state)}</output>
    </LocationProbe>
  );
}

function Editor({ onAnswer }: { onAnswer(leave: boolean): void }) {
  const [typed, setTyped] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const unsaved = typed !== saved;
  const { dialog, leave } = useLeaveGuard({ unsaved, busy, what: 'playbook' });
  // Written after the guard's own effects, so a spec that reads it knows the guard has caught up.
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (nameRef.current) nameRef.current.dataset.unsaved = String(unsaved);
  }, [unsaved]);
  useEffect(() => {
    const save = () => setSaved(typed);
    const saving = () => setBusy(true);
    window.addEventListener('harness:saved', save);
    window.addEventListener('harness:saving', saving);
    return () => {
      window.removeEventListener('harness:saved', save);
      window.removeEventListener('harness:saving', saving);
    };
  }, [typed]);
  return (
    <>
      <input
        ref={nameRef}
        aria-label="Name"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <Link to="/other">Another page</Link>
      <button type="button" onClick={() => void navigate('?tab=two')}>
        Change the search
      </button>
      <button type="button" onClick={() => void navigate('#part')}>
        Change the hash
      </button>
      <button type="button" onClick={() => void navigate('/edit', { replace: true, state: 'new' })}>
        Replace the state
      </button>
      <button type="button" onClick={() => leave(() => void navigate('/deleted'))}>
        Delete
      </button>
      <button type="button" onClick={() => void askToLeave().then(onAnswer)}>
        Ask
      </button>
      {/* Sign-out as the user menu does it, with a call that fails: nothing is navigated. */}
      <button type="button" onClick={() => void askToLeave().then(onAnswer)}>
        Sign out, failing
      </button>
      <button
        type="button"
        onClick={() =>
          void askToLeave().then((ok) => {
            if (ok) void navigate('/signin', { replace: true });
          })
        }
      >
        Sign out
      </button>
      {dialog}
    </>
  );
}
