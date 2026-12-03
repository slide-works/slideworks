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

export function createWakeLock(nav: WakeLockHost = navigator as WakeLockHost): ScreenLock {
  const api = nav.wakeLock;
  let sentinel: Sentinel | null = null;
  const lost = new Set<() => void>();
  // A release the page asked for is not a loss.
  let releasing = false;

  const onRelease = () => {
    sentinel = null;
    if (releasing) return;
    for (const cb of [...lost]) cb();
  };

  return {
    supported: api !== undefined,
    async hold() {
      if (api === undefined) return 'unsupported';
      if (sentinel !== null) return 'held';
      try {
        const next = await api.request('screen');
        sentinel = next;
        next.addEventListener('release', onRelease);
        return 'held';
      } catch {
        return 'refused';
      }
    },
    release() {
      const current = sentinel;
      sentinel = null;
      if (current === null) return;
      releasing = true;
      current.removeEventListener('release', onRelease);
      void current.release().finally(() => {
        releasing = false;
      });
    },
    onLost(cb) {
      lost.add(cb);
      return () => void lost.delete(cb);
    },
  };
}
