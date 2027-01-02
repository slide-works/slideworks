import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router-dom';
import { ModalDialog } from '../sharing/ModalDialog';
import { registerAsk } from './askToLeave';

// The question for each kind of thing that leaving would lose.
const typed = (what: string) => ({
  title: 'Leave without saving?',
  body: `Your changes to this ${what} aren't saved.`,
  go: 'Leave without saving',
});
const WORDS = {
  playbook: typed('playbook'),
  page: typed('page'),
  template: typed('template'),
  upload: {
    title: 'Stop the upload?',
    body: "Your files aren't all uploaded. Leaving this page stops them.",
    go: 'Stop and leave',
  },
};

type Pending = { promise: Promise<boolean>; resolve(leave: boolean): void };

// Stops typed text or a running upload from being lost: asks before a move to another pathname, and has the browser
// ask before a reload, a close or an outside address. One per screen (the router allows one blocker); render `dialog`
// once. `leave(go)` is for the app's own moves after a create or a delete: what `go` navigates to is not asked about.
export function useLeaveGuard({
  unsaved,
  busy = false,
  what,
  failed = 0,
}: {
  unsaved: boolean;
  // A save is running: only the browser asks.
  busy?: boolean;
  what: keyof typeof WORDS;
  // How many of the things that would be lost have failed. One that fails while the question is open keeps the person
  // here to see it.
  failed?: number;
}): { dialog: ReactNode; leave(go: () => void): void } {
  const unsavedRef = useRef(unsaved);
  useLayoutEffect(() => {
    unsavedRef.current = unsaved;
  });
  const failedRef = useRef(failed);
  useLayoutEffect(() => {
    failedRef.current = failed;
  });
  // failed, as it was when the question was asked.
  const failedBefore = useRef(failed);
  const off = useRef(false);
  // Set after askToLeave is answered with "Leave": the move the caller then makes is not asked about. It lasts until
  // the next navigation, whatever the person taps meanwhile, or until the caller says with askAgain that it failed.
  const passed = useRef(false);

  const pending = useRef<Pending | null>(null);
  const [asking, setAsking] = useState(false);
  if (asking && !unsaved) setAsking(false);

  const answer = useCallback((leave: boolean) => {
    const asked = pending.current;
    pending.current = null;
    setAsking(false);
    asked?.resolve(leave);
  }, []);

  const shouldBlock = useCallback<BlockerFunction>(({ currentLocation, nextLocation }) => {
    if (currentLocation.pathname === nextLocation.pathname) return false;
    if (passed.current) {
      passed.current = false;
      return false;
    }
    if (off.current || !unsavedRef.current) return false;
    failedBefore.current = failedRef.current;
    return true;
  }, []);
  const blocker = useBlocker(shouldBlock);

  // Saved while the question was open: there is nothing to ask about, so what was waiting goes ahead. Failed instead:
  // it is called off, so that the failure is seen.
  useEffect(() => {
    if (unsaved) return;
    const go = failedRef.current <= failedBefore.current;
    pending.current?.resolve(go);
    pending.current = null;
    if (blocker.state !== 'blocked') return;
    if (go) blocker.proceed();
    else blocker.reset();
  }, [unsaved, blocker]);

  useEffect(() => {
    const unregister = registerAsk({
      ask: () => {
        if (!unsavedRef.current) return Promise.resolve(true);
        if (pending.current === null) {
          let resolve: (leave: boolean) => void = () => {};
          const promise = new Promise<boolean>((done) => {
            resolve = done;
          });
          pending.current = { promise, resolve };
          failedBefore.current = failedRef.current;
          setAsking(true);
        }
        return pending.current.promise;
      },
      askAgain: () => {
        passed.current = false;
      },
    });
    return () => {
      unregister();
      pending.current?.resolve(true);
      pending.current = null;
    };
  }, []);

  useEffect(() => {
    if (!unsaved && !busy) return;
    const ask = (event: BeforeUnloadEvent) => {
      if (off.current || passed.current) return;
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
      passed.current = true;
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
          {WORDS[what].title}
        </h2>
        <p id={bodyId} className="text-meta text-ink-muted">
          {WORDS[what].body}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" data-testid="leave-stay" className="btn-ghost" onClick={stay}>
            Stay
          </button>
          <button type="button" data-testid="leave-go" className="btn-danger" onClick={go}>
            {WORDS[what].go}
          </button>
        </div>
      </div>
    </ModalDialog>
  ) : null;

  return { dialog, leave };
}
