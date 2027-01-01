import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../player/Player';
import { RoomScreen } from '../presentation/RoomScreen';
import { SlideRenderer, type RenderableSlide } from '../slides/SlideRenderer';
import { deckPlay } from '../test-support/fixtures/screens';
import { guestWheel, landedWheel, readyWheel, WHEEL_KEY } from '../test-support/fixtures/wheel';
import type { Wheel } from './types';
import { useSlideWheel } from './useSlideWheel';
import { WheelSourceProvider } from './WheelSource';

// Where the live wheel reaches a slide. A probe stands for a layout, inside the slide every screen draws.
const seen = vi.hoisted(() => ({ wheel: undefined as unknown, stage: undefined as unknown }));

function Probe() {
  const wheel = useSlideWheel();
  useEffect(() => {
    seen.wheel = wheel;
  });
  return null;
}

vi.mock('../slides/SlideFrame', () => ({
  SlideFrame: ({ children }: { children: ReactNode }) => children,
}));
// The sample's first slide is a title slide.
vi.mock('../slides/layouts', () => ({ LAYOUTS: { title: () => createElement(Probe) } }));
vi.mock('../player/PlayerStage', () => ({ PlayerStage: () => seen.stage as ReactNode }));
vi.mock('../polls/presenter/usePollControl', () => ({ usePollControl: () => ({}) }));
vi.mock('../qa/presenter/useQaControl', () => ({ useQaControl: () => ({}) }));
vi.mock('../openResponses/presenter/useOpenResponseControl', () => ({
  useOpenResponsePanel: () => ({}),
}));
vi.mock('../live/LiveSessionProvider', () => ({
  useLiveSessionContext: () => ({ liveView: null, live: false, reportError: () => undefined }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const own: RenderableSlide = { ...deckPlay.slides[0]!, wheel: { key: WHEEL_KEY! } };
const other: RenderableSlide = { ...own, wheel: { key: 'another-slide' } };
// A guest's slide has no key.
const guests: RenderableSlide = deckPlay.slides[0]!;

let root: Root;
const wheel = () => seen.wheel as Wheel | null;
const slide = (drawn: RenderableSlide = own, still = false) =>
  createElement(SlideRenderer, { slide: drawn, deck: deckPlay as never, total: 3, step: 0, still });
const under = (live: Wheel | null | undefined, children: ReactNode) =>
  createElement(WheelSourceProvider, {
    source: live === undefined ? undefined : { wheel: live },
    children,
  });
const render = (element: ReactNode) => act(async () => root.render(element));

beforeEach(() => {
  seen.wheel = undefined;
  seen.stage = slide();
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

describe('the wheel on a screen', () => {
  it('reaches the slide under the room’s screen', async () => {
    await render(
      createElement(RoomScreen, {
        deckId: 'd',
        slide: 1,
        wheel: readyWheel(),
        children: slide(),
      }),
    );

    expect(wheel()).toEqual(readyWheel());
  });

  // The player mounts the source itself (C10), from the wheel of the presentation it follows.
  it('reaches the player’s stage', async () => {
    const audience = {
      position: null,
      live: false,
      driven: false,
      black: false,
      skipDeepDives: false,
      send: () => undefined,
      wheel: landedWheel(),
    };
    await render(
      createElement(MemoryRouter, null, createElement(Player, { deck: deckPlay, audience })),
    );

    expect(wheel()).toEqual(landedWheel());
  });

  it('reaches a guest’s slide, whose wheel has no key', async () => {
    await render(under(guestWheel(), slide(guests)));

    expect(wheel()).toEqual(guestWheel());
  });

  it.each([
    ['a still slide', readyWheel(), slide(own, true)],
    ['a still guest’s slide', guestWheel(), slide(guests, true)],
    ['no source', undefined, slide()],
    ['a source with no wheel', null, slide()],
    ['another slide’s key', readyWheel(), slide(other)],
    ['a slide with no key and a presenter’s wheel', readyWheel(), slide(guests)],
  ])('is null for %s', async (_, live, drawn) => {
    await render(under(live, drawn));

    // The probe drew: null is its answer, not its absence.
    expect(seen.wheel).toBeNull();
  });

  it('is not under the room’s screen before the window has joined', async () => {
    await render(createElement(RoomScreen, { deckId: 'd', slide: 1, children: slide() }));

    expect(seen.wheel).toBeNull();
  });
});
