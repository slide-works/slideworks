import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FULL_SCREEN,
  GUEST_LAYOUT_HINT_KEY,
  GUEST_LAYOUT_KEY,
  SWITCH_SHOWN,
  TWO_PANES_AUTO,
  UNFOLDED,
} from './guestLayout';
import type { GuestLayoutState } from './useGuestLayout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Screen = { full: boolean; unfolded: boolean; switchShown: boolean; two: boolean };
// The queries of a screen, as the browser would answer them.
const LAPTOP_WIDE: Screen = { full: false, unfolded: true, switchShown: false, two: true };
const UNFOLDED_WIDE: Screen = { full: false, unfolded: true, switchShown: true, two: true };
const UNFOLDED_UPRIGHT: Screen = { full: false, unfolded: true, switchShown: true, two: false };
const PHONE_UPRIGHT: Screen = { full: false, unfolded: false, switchShown: false, two: false };
const PHONE_SIDEWAYS: Screen = { full: true, unfolded: false, switchShown: false, two: false };
const DUO_SHORT: Screen = { full: true, unfolded: false, switchShown: false, two: false };

const answers = (screen: Screen): Record<string, boolean> => ({
  [FULL_SCREEN]: screen.full,
  [UNFOLDED]: screen.unfolded,
  [SWITCH_SHOWN]: screen.switchShown,
  [TWO_PANES_AUTO]: screen.two,
});

type Listener = () => void;
let current: Record<string, boolean>;
let queryListeners: Map<string, Set<Listener>>;

function stubMatchMedia() {
  queryListeners = new Map();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return current[query] ?? false;
    },
    addEventListener: (_: string, fn: Listener) => {
      const set = queryListeners.get(query) ?? new Set();
      set.add(fn);
      queryListeners.set(query, set);
    },
    removeEventListener: (_: string, fn: Listener) => queryListeners.get(query)?.delete(fn),
  }));
}

function turnTo(screen: Screen) {
  current = answers(screen);
  act(() => {
    for (const set of queryListeners.values()) for (const fn of [...set]) fn();
  });
}

function stubStorage(initial: Record<string, string> = {}, throwing = false) {
  const data = new Map(Object.entries(initial));
  const fail = () => {
    throw new Error('storage blocked');
  };
  vi.stubGlobal('localStorage', {
    getItem: throwing ? fail : (key: string) => data.get(key) ?? null,
    setItem: throwing ? fail : (key: string, value: string) => void data.set(key, value),
  });
  return data;
}

type Hook = () => GuestLayoutState;
let mounted: Root[] = [];
let containers: HTMLElement[] = [];

async function load(screen: Screen, storage: Record<string, string> = {}, throwing = false) {
  vi.resetModules();
  current = answers(screen);
  stubMatchMedia();
  const data = stubStorage(storage, throwing);
  const { useGuestLayout } = (await import('./useGuestLayout')) as { useGuestLayout: Hook };
  return { useGuestLayout, data };
}

// Mounts a caller of the hook; `latest()` is what it last rendered.
function caller(useGuestLayout: Hook) {
  let state: GuestLayoutState | null = null;
  let renders = 0;
  const Probe = () => {
    state = useGuestLayout();
    renders += 1;
    return null;
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  containers.push(container);
  mounted.push(root);
  act(() => root.render(createElement(Probe)));
  return { latest: () => state as unknown as GuestLayoutState, renders: () => renders };
}

function installBridge() {
  const post = vi.fn();
  vi.stubGlobal('slideWorksApp', { bridge: 1 });
  vi.stubGlobal('ReactNativeWebView', { postMessage: post });
  const sent = () => post.mock.calls.map(([message]) => JSON.parse(message as string));
  return sent;
}

beforeEach(() => {
  mounted = [];
  containers = [];
});

afterEach(() => {
  act(() => mounted.forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
});

describe('useGuestLayout', () => {
  it('useGuestLayout_WhenLandscapeWideAndTall_ShouldBeTwo', async () => {
    const { useGuestLayout } = await load(LAPTOP_WIDE);
    expect(caller(useGuestLayout).latest().layout).toBe('two');
  });

  it('useGuestLayout_WhenUpright_ShouldBeOne', async () => {
    const { useGuestLayout } = await load(UNFOLDED_UPRIGHT);
    expect(caller(useGuestLayout).latest().layout).toBe('one');
  });

  it('useGuestLayout_WhenShortLandscape_ShouldBeFull', async () => {
    const { useGuestLayout } = await load(DUO_SHORT);
    expect(caller(useGuestLayout).latest().layout).toBe('full');
    const picked = await load(PHONE_SIDEWAYS, { [GUEST_LAYOUT_KEY]: 'two' });
    expect(caller(picked.useGuestLayout).latest().layout).toBe('full');
    const unfolded = await load({ ...UNFOLDED_WIDE, full: true }, { [GUEST_LAYOUT_KEY]: 'two' });
    expect(caller(unfolded.useGuestLayout).latest().layout).toBe('full');
  });

  it('useGuestLayout_WhenPickedOneOnAnUnfoldedScreen_ShouldBeOneHeldWide', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE, { [GUEST_LAYOUT_KEY]: 'one' });
    const view = caller(useGuestLayout);
    expect(view.latest().layout).toBe('one');
    expect(view.latest().pick).toBe('one');
  });

  it('useGuestLayout_WhenPickedTwoUpright_ShouldBeTwo', async () => {
    const { useGuestLayout } = await load(UNFOLDED_UPRIGHT, { [GUEST_LAYOUT_KEY]: 'two' });
    expect(caller(useGuestLayout).latest().layout).toBe('two');
  });

  it('useGuestLayout_WhenSwitchNotShown_ShouldIgnoreThePick', async () => {
    const { useGuestLayout } = await load(LAPTOP_WIDE, { [GUEST_LAYOUT_KEY]: 'one' });
    const view = caller(useGuestLayout);
    expect(view.latest().layout).toBe('two');
    expect(view.latest().switchShown).toBe(false);
    expect(view.latest().hintShown).toBe(false);
    const phone = await load(PHONE_UPRIGHT, { [GUEST_LAYOUT_KEY]: 'two' });
    expect(caller(phone.useGuestLayout).latest().layout).toBe('one');
  });

  it('useGuestLayout_WhenStoredValueUnknown_ShouldReadAuto', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE, { [GUEST_LAYOUT_KEY]: 'both' });
    const view = caller(useGuestLayout);
    expect(view.latest().pick).toBe('auto');
    expect(view.latest().layout).toBe('two');
  });

  it('useGuestLayout_WhenStorageThrows_ShouldUseDefaults', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE, {}, true);
    const view = caller(useGuestLayout);
    expect(view.latest().pick).toBe('auto');
    expect(view.latest().layout).toBe('two');
    expect(view.latest().hintShown).toBe(true);
  });

  it('useGuestLayout_WhenPickWriteThrows_ShouldApplyForThisLoadOnly', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE, {}, true);
    const view = caller(useGuestLayout);
    act(() => view.latest().setPick('one'));
    expect(view.latest().layout).toBe('one');
    act(() => view.latest().dismissHint());
    expect(view.latest().hintShown).toBe(false);
    // A new page load reads the defaults again.
    const reloaded = await load(UNFOLDED_WIDE, {}, true);
    const again = caller(reloaded.useGuestLayout);
    expect(again.latest().pick).toBe('auto');
    expect(again.latest().hintShown).toBe(true);
  });

  it('useGuestLayout_WhenPickMade_ShouldBeKeptOnThePhone', async () => {
    const { useGuestLayout, data } = await load(UNFOLDED_WIDE);
    const view = caller(useGuestLayout);
    act(() => view.latest().setPick('one'));
    expect(data.get(GUEST_LAYOUT_KEY)).toBe('one');
    const reloaded = await load(UNFOLDED_WIDE, { [GUEST_LAYOUT_KEY]: 'one' });
    expect(caller(reloaded.useGuestLayout).latest().layout).toBe('one');
  });

  it('useGuestLayout_WhenPickedThroughOneCaller_ShouldUpdateEveryCaller', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE);
    const first = caller(useGuestLayout);
    const second = caller(useGuestLayout);
    act(() => first.latest().setPick('one'));
    expect(first.latest().layout).toBe('one');
    expect(second.latest().layout).toBe('one');
    expect(second.latest().pick).toBe('one');
  });

  it('useGuestLayout_WhenHintDismissed_ShouldStayDismissed', async () => {
    const { useGuestLayout, data } = await load(UNFOLDED_WIDE);
    const view = caller(useGuestLayout);
    expect(view.latest().hintShown).toBe(true);
    act(() => view.latest().dismissHint());
    expect(view.latest().hintShown).toBe(false);
    expect(data.get(GUEST_LAYOUT_HINT_KEY)).toBe('1');
    const reloaded = await load(UNFOLDED_WIDE, { [GUEST_LAYOUT_HINT_KEY]: '1' });
    expect(caller(reloaded.useGuestLayout).latest().hintShown).toBe(false);
  });

  it('useGuestLayout_WhenScreenChanges_ShouldFollowAndReportSideSheets', async () => {
    const { useGuestLayout } = await load(PHONE_UPRIGHT);
    const view = caller(useGuestLayout);
    expect(view.latest().sideSheets).toBe(false);
    turnTo(UNFOLDED_WIDE);
    expect(view.latest().layout).toBe('two');
    expect(view.latest().sideSheets).toBe(true);
    expect(view.latest().switchShown).toBe(true);
  });

  it('useGuestLayout_WhenLayoutChanges_ShouldPostOnceOverTheBridge', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE);
    const sent = installBridge();
    caller(useGuestLayout);
    const second = caller(useGuestLayout);
    expect(sent()).toEqual([{ type: 'guestLayout', layout: 'two' }]);

    act(() => second.latest().setPick('one'));
    expect(sent()).toEqual([
      { type: 'guestLayout', layout: 'two' },
      { type: 'guestLayout', layout: 'one' },
    ]);

    turnTo(PHONE_SIDEWAYS);
    expect(sent().at(-1)).toEqual({ type: 'guestLayout', layout: 'full' });
    expect(sent()).toHaveLength(3);
    // A change that leaves the layout as it was posts nothing.
    turnTo({ ...PHONE_SIDEWAYS, unfolded: true });
    expect(sent()).toHaveLength(3);
  });

  it('useGuestLayout_WhenNoBridge_ShouldNotPost', async () => {
    const { useGuestLayout } = await load(UNFOLDED_WIDE);
    const post = vi.fn();
    vi.stubGlobal('ReactNativeWebView', { postMessage: post });
    const view = caller(useGuestLayout);
    act(() => view.latest().setPick('one'));
    expect(post).not.toHaveBeenCalled();
  });
});
