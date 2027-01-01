import { act, createElement, useContext, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUEST_COUNTDOWN_TEST_IDS as COUNTDOWN } from '../countdown/guest/testIds';
import { pausedElsewhere } from '../test-support/fixtures/countdown';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { landedWheel, spinningWith } from '../test-support/fixtures/wheel';
import { GUEST_WHEEL_TEST_IDS as IDS } from '../wheel/guest/testIds';
import { receivedWheel } from '../wheel/received';
import type { Wheel } from '../wheel/types';
import { WheelSourceContext, type WheelSource } from '../wheel/WheelSource';
import type { AudienceState } from './audienceEvents';
import { GuestFollowing } from './GuestFollowing';
import type { AudienceStatus } from './useAudience';

// A probe stands for the mirrored slide, and reads what a slide part would.
const seen = vi.hoisted(() => ({ source: undefined as unknown }));
vi.mock('../slides/SlideRenderer', () => ({
  SlideRenderer: () => {
    const source = useContext(WheelSourceContext);
    useEffect(() => {
      seen.source = source;
    });
    return null;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;
const view = guestView('live');
const source = () => seen.source as WheelSource | undefined;

// A guest's wheel has no key; its spin is stamped as it arrives.
const guestOf = (wheel: Wheel): Wheel => {
  const guests = receivedWheel({ wheel: { ...wheel } }).wheel;
  delete guests.key;
  return guests;
};
const turning = (leftMs: number, id = 1) => guestOf(spinningWith(leftMs, undefined, id));
const stood = () => guestOf(landedWheel());

const on = (wheel?: Wheel, over: Partial<AudienceState> = {}): AudienceState =>
  audienceState({ ...view.state, ...(wheel && { wheel }), ...over });

const show = (state: AudienceState, status: AudienceStatus = 'live') =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(GuestFollowing, {
          view,
          state,
          status,
          setListening: () => Promise.resolve(),
        }),
      ),
    ),
  );
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const byId = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const heard = () => byId(IDS.announce)?.textContent;
const card = () => byId(IDS.card);

beforeEach(() => {
  vi.useFakeTimers();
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
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('GuestFollowing wheel', () => {
  it('gives the mirrored slide the state’s wheel, with nothing to spin it', async () => {
    const wheel = stood();

    await show(on(wheel));

    expect(source()).toEqual({ wheel });
    expect(source()?.spin).toBeUndefined();
  });

  it('gives the mirrored slide no wheel when the state has none', async () => {
    await show(on());

    expect(source()).toEqual({ wheel: null });
    expect(card()).toBeNull();
    expect(byId(IDS.announce)).toBeNull();
  });

  it('names the pick in the card and aloud only once the wheel stops', async () => {
    await show(on(turning(5000)));

    await pass(4999);
    // Drawn, and holding the name already: what follows is no proof without this.
    expect(source()?.wheel?.last?.name).toBe('Noor');
    expect(card()?.textContent).toContain('Spinning…');
    expect(card()?.textContent).not.toContain('Noor');
    expect(card()?.textContent).not.toContain('Ploy');
    expect(card()?.textContent).not.toContain('Picked');
    expect(heard()).toBe('');

    await pass(1);
    expect(card()?.textContent).toContain('Noor');
    expect(heard()).toBe('Picked: Noor');
  });

  it('says a spin once, through a reconnect and another language', async () => {
    await show(on(turning(5000)));
    await pass(5000);
    expect(heard()).toBe('Picked: Noor');

    // The same words throughout: a live region reads only what changes.
    const words = byId(IDS.announce)!.firstChild;
    await show(on(turning(0)), 'reconnecting');
    await show(on(stood()));
    await show(
      on(
        { ...stood(), last: { index: 1, name: 'นูร์' } },
        { language: { code: 'th', fallbackLines: 0 } },
      ),
    );

    expect(card()?.textContent).toContain('นูร์');
    expect(heard()).toBe('Picked: Noor');
    expect(byId(IDS.announce)!.firstChild).toBe(words);
  });

  it('keeps another slide’s countdown as a strip over the wheel’s card', async () => {
    await show(on(stood(), { countdown: pausedElsewhere() }));

    const strip = byId(COUNTDOWN.strip)!;
    expect(strip).not.toBeNull();
    expect(byId(COUNTDOWN.card)).toBeNull();
    expect(strip.compareDocumentPosition(card()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says a spin that a reload came into the middle of', async () => {
    await show(on(turning(2000)));
    expect(heard()).toBe('');

    await pass(2000);

    expect(heard()).toBe('Picked: Noor');
  });

  it('says nothing on a page opened after the wheel has landed', async () => {
    await show(on(stood()));
    await pass(6000);

    expect(card()?.textContent).toContain('Noor');
    expect(heard()).toBe('');
  });

  it('says two spins that pick the same name both', async () => {
    await show(on(turning(5000, 1)));
    await pass(5000);
    expect(heard()).toBe('Picked: Noor');

    await show(on(turning(5000, 2)));
    // Emptied, so that the same words are new to the reader.
    expect(heard()).toBe('');
    await pass(5000);

    expect(heard()).toBe('Picked: Noor');
  });

  it('says nothing when the presenter moves on mid-spin', async () => {
    const current = view.state.current!;
    await show(on(turning(5000)));
    await pass(1000);
    expect(card()).not.toBeNull();

    await show(on(undefined, { current: { ...current, index: current.index + 1 } }));
    expect(card()).toBeNull();
    await pass(6000);
    await show(on(stood()));

    expect(card()).not.toBeNull();
    expect(heard()).toBe('');
  });
});
