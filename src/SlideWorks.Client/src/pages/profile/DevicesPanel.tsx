import { useEffect, useId, useRef, useState } from 'react';
import { revokeDeviceSession, type DeviceRow } from '@slideworks/core/deviceSessions';
import { ApiError } from '../../api/client';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { PanelHeader } from './PanelHeader';

// The Signed-in devices panel (K4): one row per phone signed in to the person's account, beside Connected agents.
// Sign out asks first in a dialog, then sends DELETE /api/auth/device-sessions/{id}. While that runs the dialog can't be
// confirmed, cancelled or closed. Once the row is gone focus goes to the next row's Sign out button, or to the panel
// heading when it was the last row. A 404 (already signed out) counts as success. Any other failure keeps the row, says so and puts focus back on its Sign out button.
export function DevicesPanel({ devices: initial }: { devices: DeviceRow[] }) {
  const [devices, setDevices] = useState(initial);
  const [asking, setAsking] = useState<DeviceRow | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where focus goes once a signed-out row has left the page: the next row's id, or null for the heading.
  const focusAfter = useRef<string | null | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const signOutRefs = useRef(new Map<string, HTMLButtonElement>());
  const titleId = useId();
  const hintId = useId();

  useEffect(() => {
    const next = focusAfter.current;
    if (next === undefined) return;
    focusAfter.current = undefined;
    if (next === null) headingRef.current?.focus();
    else signOutRefs.current.get(next)?.focus();
  }, [devices]);

  function ask(device: DeviceRow) {
    setAsking(device);
    setError(null);
  }

  function cancel() {
    if (sending) return;
    // ModalDialog puts focus back on the Sign out button that opened it.
    setAsking(null);
  }

  async function signOut(device: DeviceRow) {
    setSending(true);
    try {
      await revokeDeviceSession(device.id);
    } catch (cause) {
      // K4 answers 404 when the session is already gone (ended on another tab or by the app): that is signed out.
      if (!(cause instanceof ApiError && cause.status === 404)) {
        setSending(false);
        setAsking(null);
        setError(`Couldn't sign out ${device.deviceName}. Try again.`);
        return;
      }
    }
    const next = devices[devices.findIndex((d) => d.id === device.id) + 1];
    focusAfter.current = next?.id ?? null;
    setDevices((current) => current.filter((d) => d.id !== device.id));
    setSending(false);
    setAsking(null);
  }

  return (
    <section
      data-testid="profile-devices"
      aria-labelledby="profile-devices-title"
      className="panel grid grid-cols-1 overflow-hidden"
    >
      <PanelHeader id="profile-devices-title" title="Signed-in devices" headingRef={headingRef} />
      {error !== null && (
        <p
          role="alert"
          data-testid="profile-devices-error"
          className="px-4 pt-3 text-meta text-bad"
        >
          {error}
        </p>
      )}
      {devices.length === 0 ? (
        <p data-testid="profile-devices-empty" className="p-4 text-meta text-ink-muted">
          No phones are signed in.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 p-4">
          {devices.map((device) => (
            <li
              key={device.id}
              data-testid="profile-device"
              data-device-id={device.id}
              className="flex flex-wrap items-start justify-between gap-3 text-meta"
            >
              <div className="grid min-w-0 grow basis-48 wrap-anywhere">
                <span data-testid="profile-device-name" className="font-semibold text-ink">
                  {device.deviceName}
                </span>
                <span data-testid="profile-device-signed-in" className="text-ink-muted">
                  Signed in {device.signedInLabel}
                </span>
                <span data-testid="profile-device-last-used" className="text-ink-muted">
                  Last used {device.lastUsedLabel}
                </span>
              </div>
              <button
                type="button"
                data-testid="profile-device-sign-out"
                aria-label={`Sign out ${device.deviceName}`}
                ref={(node) => {
                  if (node === null) signOutRefs.current.delete(device.id);
                  else signOutRefs.current.set(device.id, node);
                }}
                onClick={() => ask(device)}
                className="btn-ghost ml-auto"
              >
                Sign out
              </button>
            </li>
          ))}
        </ul>
      )}
      {asking !== null && (
        <ModalDialog
          labelledBy={titleId}
          describedBy={hintId}
          testId="profile-device-dialog"
          widthClassName="max-w-md"
          onClose={cancel}
        >
          <div className="grid gap-4 p-5">
            <h2 id={titleId} className="text-base font-bold text-ink">
              Sign out {asking.deviceName}?
            </h2>
            <p id={hintId} className="text-meta text-ink-muted">
              The app will need to sign in again.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="profile-device-cancel"
                aria-label={`Cancel signing out ${asking.deviceName}`}
                disabled={sending}
                onClick={cancel}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="profile-device-confirm"
                aria-label={`Sign out ${asking.deviceName}`}
                disabled={sending}
                onClick={() => void signOut(asking)}
                className="btn-danger"
              >
                Sign out
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}
