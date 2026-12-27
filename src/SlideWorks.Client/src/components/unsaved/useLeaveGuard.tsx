import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router-dom';
import { ModalDialog } from '../sharing/ModalDialog';
import { registerAsk } from './askToLeave';

type Pending = { promise: Promise<boolean>; resolve(leave: boolean): void };

// Stops text that is typed and not saved from being lost: asks before a move to another pathname, and has the browser
// ask before a reload, a close or an outside address. One per screen (the router allows one blocker); render `dialog`
// once. `leave(go)` is for the app's own moves after a create or a delete: what `go` navigates to is not asked about.
export function useLeaveGuard({
  unsaved,
  busy = false,
  what,
}: {
  unsaved: boolean;
  // A save is running: only the browser asks.
  busy?: boolean;
  what: 'playbook' | 'page' | 'template';
}): { dialog: ReactNode; leave(go: () => void): void } {
  const unsavedRef = useRef(unsaved);
  useLayoutEffect(() => {
    unsavedRef.current = unsaved;
  });
  const off = useRef(false);
  // Set after askToLeave is answered with "Leave": the move the caller then makes is not asked about. It ends with
  // that move, or with the person's next tap or key, which means the move never happened.
  const endPass = useRef<(() => void) | null>(null);
  const clearPass = useCallback(() => {
    endPass.current?.();
    endPass.current = null;
  }, []);

  const pending = useRef<Pending | null>(null);
  const [asking, setAsking] = useState(false);
  if (asking && !unsaved) setAsking(false);

  const answer = useCallback((leave: boolean) => {
    const asked = pending.current;
    pending.current = null;
    setAsking(false);
    asked?.resolve(leave);
  }, []);

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation, historyAction }) => {
      if (off.current || currentLocation.pathname === nextLocation.pathname) return false;
      if (endPass.current !== null) {
        clearPass();
        // Back and Forward are the person's own, never the move that was asked about.
        if (historyAction !== 'POP') return false;
      }
      return unsavedRef.current;
    },
    [clearPass],
  );
  const blocker = useBlocker(shouldBlock);

  // Saved while the question was open: there is nothing to ask about, so what was waiting goes ahead.
  useEffect(() => {
    if (unsaved) return;
    pending.current?.resolve(true);
    pending.current = null;
    if (blocker.state === 'blocked') blocker.proceed();
  }, [unsaved, blocker]);

  useEffect(() => {
    const unregister = registerAsk(() => {
      if (!unsavedRef.current) return Promise.resolve(true);
      if (pending.current === null) {
        let resolve: (leave: boolean) => void = () => {};
        const promise = new Promise<boolean>((done) => {
          resolve = done;
        });
        pending.current = { promise, resolve };
        setAsking(true);
      }
      return pending.current.promise;
    });
    return () => {
      unregister();
      clearPass();
      pending.current?.resolve(true);
      pending.current = null;
    };
  }, [clearPass]);

  useEffect(() => {
    if (!unsaved && !busy) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (off.current || endPass.current !== null) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved, busy]);

  const leave = useCallback((go: () => void) => {
    off.current = true;
    try {
      go();
    } finally {
      off.current = false;
    }
  }, []);

  const titleId = useId();
  const bodyId = useId();

  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset();
    answer(false);
  };

  const go = () => {
    if (pending.current !== null) {
      clearPass();
      const end = () => clearPass();
      document.addEventListener('pointerdown', end, true);
      document.addEventListener('keydown', end, true);
      endPass.current = () => {
        document.removeEventListener('pointerdown', end, true);
        document.removeEventListener('keydown', end, true);
      };
      answer(true);
    }
    if (blocker.state === 'blocked') blocker.proceed();
  };

  const open = unsaved && (asking || blocker.state === 'blocked');
  const dialog = open ? (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId="leave-dialog"
      widthClassName="max-w-md"
      onClose={stay}
    >
      <div className="grid grid-cols-1 gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Leave without saving?
        </h2>
        <p id={bodyId} className="text-meta text-ink-muted">
          Your changes to this {what} aren&apos;t saved.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" data-testid="leave-stay" className="btn-ghost" onClick={stay}>
            Stay
          </button>
          <button type="button" data-testid="leave-go" className="btn-danger" onClick={go}>
            Leave without saving
          </button>
        </div>
      </div>
    </ModalDialog>
  ) : null;

  return { dialog, leave };
}
