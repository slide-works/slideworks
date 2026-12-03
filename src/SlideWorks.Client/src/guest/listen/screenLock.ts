import type { HoldResult } from './types';

// The screen wake lock behind one seam (C6). Only the controller uses it; it holds no reasons, the controller does.
export type ScreenLock = {
  supported: boolean;
  // May be called outside a tap; 'refused' when the browser wants a gesture.
  hold(): Promise<HoldResult>;
  release(): void;
  onLost(cb: () => void): () => void;
};

type Sentinel = {
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
  removeEventListener(type: 'release', cb: () => void): void;
};
type WakeLockHost = { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } };

// One acquisition is one request and, once granted, one lock. It has its own loss handler, so a late event from an
// earlier lock never answers for a newer one.
type Acquisition = {
  cancelled: boolean;
  sentinel: Sentinel | null;
  outcome: Promise<HoldResult>;
};

export function createWakeLock(nav: WakeLockHost = navigator as WakeLockHost): ScreenLock {
  const api = nav.wakeLock;
  let active: Acquisition | null = null;
  const lost = new Set<() => void>();

  const acquire = (wakeLock: NonNullable<WakeLockHost['wakeLock']>): Acquisition => {
    const acquisition: Acquisition = {
      cancelled: false,
      sentinel: null,
      outcome: Promise.resolve('refused'),
    };
    const onRelease = () => {
      // A release the page asked for is not a loss.
      if (acquisition.cancelled) return;
      acquisition.cancelled = true;
      acquisition.sentinel = null;
      if (active === acquisition) active = null;
      for (const cb of [...lost]) cb();
    };
    acquisition.outcome = wakeLock.request('screen').then(
      (sentinel): HoldResult => {
        if (acquisition.cancelled) {
          // The page released while the request was pending: give the lock back as it arrives.
          void sentinel.release().catch(() => undefined);
          return 'refused';
        }
        acquisition.sentinel = sentinel;
        sentinel.addEventListener('release', onRelease);
        return 'held';
      },
      (): HoldResult => {
        if (active === acquisition) active = null;
        return 'refused';
      },
    );
    return acquisition;
  };

  return {
    supported: api !== undefined,
    hold() {
      if (api === undefined) return Promise.resolve('unsupported');
      active ??= acquire(api);
      return active.outcome;
    },
    release() {
      const current = active;
      active = null;
      if (current === null) return;
      current.cancelled = true;
      // A lock still pending is given back by its request when it is granted.
      current.sentinel?.release().catch(() => undefined);
      current.sentinel = null;
    },
    onLost(cb) {
      lost.add(cb);
      return () => void lost.delete(cb);
    },
  };
}
