import { useSyncExternalStore } from 'react';
import type { KeyValueStore } from '@slideworks/core/platform';
import { useAppRuntime } from '../platform/appRuntime';

export const SPEAKER_LAYOUT_KEY = 'sw-speaker-layout';

export type SpeakerLayoutPick = 'presenter' | 'phone';

type PickStore = {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => SpeakerLayoutPick;
  set: (pick: SpeakerLayoutPick) => void;
};

function readStored(kv: KeyValueStore): SpeakerLayoutPick {
  try {
    return kv.getItem(SPEAKER_LAYOUT_KEY) === 'phone' ? 'phone' : 'presenter';
  } catch {
    return 'presenter';
  }
}

// One store per app (per kv store), so the status row's switch and the speaker screen re-render together.
const stores = new WeakMap<KeyValueStore, PickStore>();

function storeFor(kv: KeyValueStore): PickStore {
  const existing = stores.get(kv);
  if (existing) return existing;
  let current = readStored(kv);
  const listeners = new Set<() => void>();
  const store: PickStore = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    snapshot: () => current,
    set: (pick) => {
      // A write that throws still applies until the app restarts; it is just not kept.
      try {
        kv.setItem(SPEAKER_LAYOUT_KEY, pick);
      } catch {
        // not kept
      }
      current = pick;
      listeners.forEach((listener) => listener());
    },
  };
  stores.set(kv, store);
  return store;
}

// The speaker's layout pick (D11): the presenter view or the phone layout, kept on the phone for every talk.
export function useSpeakerLayoutPick(): {
  pick: SpeakerLayoutPick;
  setPick: (pick: SpeakerLayoutPick) => void;
} {
  const { kv } = useAppRuntime();
  const store = storeFor(kv);
  const pick = useSyncExternalStore(store.subscribe, store.snapshot);
  return { pick, setPick: store.set };
}
