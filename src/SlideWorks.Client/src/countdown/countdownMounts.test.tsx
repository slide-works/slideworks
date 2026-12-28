import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player, type AudienceControl } from '../player/Player';
import { RoomScreen } from '../presentation/RoomScreen';
import { SlideRenderer, type RenderableSlide } from '../slides/SlideRenderer';
import { runningWith, slideTimer } from '../test-support/fixtures/countdown';
import { deckPlay } from '../test-support/fixtures/screens';
import { receivedCountdown } from './received';
import { useSlideClock, type SlideClock } from './useSlideClock';

// Where the live countdown reaches a slide. A probe stands for a layout, inside the slide every screen draws, and for
// the stage of the player.
const seen = vi.hoisted(() => ({ clock: undefined as unknown, timer: undefined as unknown }));

function Probe() {
  const clock = useSlideClock();
  useEffect(() => {
    seen.clock = clock;
  });
  return null;
}

vi.mock('../slides/SlideFrame', () => ({
  SlideFrame: ({ children }: { children: ReactNode }) => children,
}));
// The sample's first slide is a title slide.
vi.mock('../slides/layouts', () => ({ LAYOUTS: { title: () => createElement(Probe) } }));
vi.mock('../player/PlayerStage', async () => {
  const { SlideTimerProvider } = await import('./CountdownSource');
  return {
    PlayerStage: () =>
      createElement(SlideTimerProvider, {
        timer: seen.timer as never,
        still: false,
        children: createElement(Probe),
      }),
  };
});
vi.mock('../polls/presenter/usePollControl', () => ({ usePollControl: () => ({}) }));
vi.mock('../qa/presenter/useQaControl', () => ({ useQaControl: () => ({}) }));
vi.mock('../openResponses/presenter/useOpenResponseControl', () => ({
  useOpenResponsePanel: () => ({}),
}));
vi.mock('../live/LiveSessionProvider', () => ({
  useLiveSessionContext: () => ({ liveView: null, live: false, reportError: () => undefined }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const timed: RenderableSlide = { ...deckPlay.slides[0]!, timer: slideTimer() };
const running = receivedCountdown({ countdown: runningWith(90_000) }).countdown;

let root: Root;
const clock = () => seen.clock as SlideClock | null;
const slide = (still = false) =>
  createElement(SlideRenderer, { slide: timed, deck: deckPlay as never, total: 3, step: 0, still });
const render = (element: React.ReactElement) => act(async () => root.render(element));

beforeEach(() => {
  seen.clock = undefined;
  seen.timer = slideTimer();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('the countdown on a screen', () => {
  it('reaches the slide under the room’s screen', async () => {
    await render(
      createElement(RoomScreen, { deckId: 'd', slide: 1, countdown: running, children: slide() }),
    );

    expect(clock()?.phase).toBe('running');
  });

  it.each([
    ['the window has not joined', false],
    ['the slide is a still picture', true],
  ])('leaves the slide standing when %s', async (_, still) => {
    await render(
      createElement(RoomScreen, {
        deckId: 'd',
        slide: 1,
        ...(still && { countdown: running }),
        children: slide(still),
      }),
    );

    expect(clock()?.phase).toBe('still');
  });

  const audience = (over: Partial<AudienceControl>): AudienceControl => ({
    position: null,
    live: false,
    driven: false,
    black: false,
    skipDeepDives: false,
    send: () => undefined,
    ...over,
  });
  const player = (over: Partial<AudienceControl>) =>
    createElement(
      MemoryRouter,
      null,
      createElement(Player, { deck: deckPlay, audience: audience(over) }),
    );

  it.each([
    ['not joined', {}, 'still'],
    ['joined with a countdown', { countdown: running }, 'running'],
    ['joined with none', { countdown: null }, null],
    ['drawing a slide the hub has not answered for', { countdown: null, settled: false }, 'still'],
  ] as const)('reaches the player’s stage when %s', async (_, over, phase) => {
    await render(player(over));

    expect(clock()?.phase ?? null).toBe(phase);
  });
});
