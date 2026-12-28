import { act, createElement, useContext, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CountdownSourceContext, type CountdownSource } from '../countdown/CountdownSource';
import { runningHere } from '../test-support/fixtures/countdown';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { GuestFollowing } from './GuestFollowing';

// A probe stands for the mirrored slide, and reads what a slide part would.
const seen = vi.hoisted(() => ({ source: undefined as unknown }));
vi.mock('../slides/SlideRenderer', () => ({
  SlideRenderer: () => {
    const source = useContext(CountdownSourceContext);
    useEffect(() => {
      seen.source = source;
    });
    return null;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const source = () => seen.source as CountdownSource | undefined;
const view = guestView('live');
const show = (countdown?: ReturnType<typeof runningHere>) =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(GuestFollowing, {
          view,
          state: audienceState({ ...view.state, ...(countdown && { countdown }) }),
          status: 'live',
          setListening: () => Promise.resolve(),
        }),
      ),
    ),
  );

beforeEach(() => {
  seen.source = undefined;
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('GuestFollowing countdown', () => {
  it('gives the mirrored slide the state’s countdown', async () => {
    await show(runningHere());

    expect(source()?.countdown?.here).toBe(true);
    expect(source()?.settled).toBe(true);
  });

  it('gives the mirrored slide none when the state has none', async () => {
    await show();

    expect(source()).toEqual({ countdown: null, settled: true });
  });
});
