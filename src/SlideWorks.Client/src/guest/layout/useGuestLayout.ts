import { useSyncExternalStore } from 'react';
import { bridgeAvailable, type GuestToApp } from '@slideworks/core/liveSpeech/guestBridge';
import {
  FULL_SCREEN,
  GUEST_LAYOUT_HINT_KEY,
  GUEST_LAYOUT_KEY,
  SWITCH_SHOWN,
  TWO_PANES_AUTO,
  UNFOLDED,
} from './guestLayout';

export type GuestLayout = 'two' | 'one' | 'full';
export type GuestLayoutPick = 'auto' | 'two' | 'one';

export type GuestLayoutState = {
  layout: GuestLayout;
  pick: GuestLayoutPick;
  setPick(pick: GuestLayoutPick): void;
  switchShown: boolean;
  sideSheets: boolean;
  hintShown: boolean;
  dismissHint(): void;
};

type BridgeWindow = Window & {
  slideWorksApp?: { bridge?: unknown };
  ReactNativeWebView?: { postMessage(message: string): void };
};

// One store per page (C5): every caller sees the same state, and the app is told about each change once.
const QUERIES = [FULL_SCREEN, UNFOLDED, SWITCH_SHOWN, TWO_PANES_AUTO] as const;
const listeners = new Set<() => void>();
let removeQueryListeners: (() => void) | null = null;
let pick: GuestLayoutPick | null = null;
let hintDismissed: boolean | null = null;
let snapshot: GuestLayoutState | null = null;
let posted: GuestLayout | null = null;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Not kept; the change still applies for this page load.
  }
}

function currentPick(): GuestLayoutPick {
  if (pick === null) {
    const stored = readStorage(GUEST_LAYOUT_KEY);
    pick = stored === 'two' || stored === 'one' ? stored : 'auto';
  }
  return pick;
}

function currentHintDismissed(): boolean {
  hintDismissed ??= readStorage(GUEST_LAYOUT_HINT_KEY) === '1';
  return hintDismissed;
}

function setPick(next: GuestLayoutPick) {
  pick = next;
  writeStorage(GUEST_LAYOUT_KEY, next);
  changed();
}

function dismissHint() {
  hintDismissed = true;
  writeStorage(GUEST_LAYOUT_HINT_KEY, '1');
  changed();
}

const matches = (query: string) => window.matchMedia(query).matches;

function compute(): GuestLayoutState {
  const picked = currentPick();
  const switchShown = matches(SWITCH_SHOWN);
  const layout: GuestLayout = matches(FULL_SCREEN)
    ? 'full'
    : switchShown && picked !== 'auto'
      ? picked
      : matches(TWO_PANES_AUTO)
        ? 'two'
        : 'one';
  const next: GuestLayoutState = {
    layout,
    pick: picked,
    setPick,
    switchShown,
    sideSheets: matches(UNFOLDED),
    hintShown: switchShown && !currentHintDismissed(),
    dismissHint,
  };
  const last = snapshot;
  if (
    last !== null &&
    last.layout === next.layout &&
    last.pick === next.pick &&
    last.switchShown === next.switchShown &&
    last.sideSheets === next.sideSheets &&
    last.hintShown === next.hintShown
  ) {
    return last;
  }
  return next;
}

const getSnapshot = () => {
  snapshot = compute();
  return snapshot;
};

function postLayout(layout: GuestLayout) {
  if (posted === layout) return;
  const win = window as BridgeWindow;
  if (!bridgeAvailable(win) || win.ReactNativeWebView === undefined) return;
  posted = layout;
  const message: GuestToApp = { type: 'guestLayout', layout };
  win.ReactNativeWebView.postMessage(JSON.stringify(message));
}

function changed() {
  const before = snapshot;
  const after = getSnapshot();
  if (listeners.size === 0) return;
  if (after !== before) {
    for (const notify of [...listeners]) notify();
  }
  postLayout(after.layout);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    const lists = QUERIES.map((query) => window.matchMedia(query));
    lists.forEach((list) => list.addEventListener('change', changed));
    removeQueryListeners = () =>
      lists.forEach((list) => list.removeEventListener('change', changed));
    postLayout(getSnapshot().layout);
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) {
      removeQueryListeners?.();
      removeQueryListeners = null;
    }
  };
}

const SERVER: GuestLayoutState = {
  layout: 'one',
  pick: 'auto',
  setPick: () => {},
  switchShown: false,
  sideSheets: false,
  hintShown: false,
  dismissHint: () => {},
};

export const useGuestLayout = (): GuestLayoutState =>
  useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
