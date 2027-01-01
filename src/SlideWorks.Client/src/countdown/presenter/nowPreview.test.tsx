import { act, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PresenterPage } from '../../pages/PresenterPage';
import { runningWith } from '../../test-support/fixtures/countdown';
import { presentationState } from '../../test-support/fixtures/presenting';
import { receivedCountdown } from '../received';
import { useSlideClock, type SlideClock } from '../useSlideClock';

// The countdown on its way from the presenter window to the slide in its Now preview. A probe with a timer stands for
// the preview's picture and notes the clock it is given.
const seen = vi.hoisted(() => ({ state: null as unknown, clock: undefined as unknown }));

vi.mock('../../presentation/PresenterThumb', async () => {
  const { SlideTimerProvider } = await import('../CountdownSource');
  const { slideTimer } = await import('../../test-support/fixtures/countdown');
  function Probe({ slide }: { slide: number }) {
    const clock = useSlideClock();
    useEffect(() => {
      // Slide 8 is on screen: the Now preview. Next draws another.
      if (slide === 8) seen.clock = clock;
    });
    return null;
  }
  return {
    PresenterThumb: ({ slide }: { slide: number }) => (
      <SlideTimerProvider timer={slideTimer()} still={false}>
        <Probe slide={slide} />
      </SlideTimerProvider>
    ),
  };
});
vi.mock('../../presentation/usePresentation', () => ({
  usePresentation: () => ({ status: 'live', state: seen.state, clockMinutes: 600, elapsedMs: 0 }),
}));
vi.mock('../../api/presenter', async () => {
  const { presenterView } = await import('../../test-support/fixtures/presenting');
  return { getPresenterView: () => Promise.resolve(presenterView()) };
});
vi.mock('../../realtime/useDeckRealtime', () => ({ useDeckRealtime: () => undefined }));
// The rest of the window talks to the server and draws no slide of the talk.
function passThrough({ children }: { children: ReactNode }) {
  return children;
}
vi.mock('../../polls/presenter/usePollControl', () => ({ usePollControl: () => ({}) }));
vi.mock('../../qa/presenter/useQaControl', () => ({ useQaControl: () => ({}) }));
vi.mock('../../openResponses/presenter/useOpenResponseControl', () => ({
  useOpenResponsePanel: () => ({}),
}));
vi.mock('../../qa/presenter/QaControlLive', () => ({ QaControlLive: passThrough }));
vi.mock('../../polls/presenter/PollControlLive', () => ({ PollControlLive: passThrough }));
vi.mock('../../openResponses/presenter/OpenResponseControlLive', () => ({
  OpenResponseControlLive: passThrough,
}));
vi.mock('../../quickPolls/useQuickPoll', () => ({
  useQuickPoll: () => ({ control: null, off: null, error: null }),
  useQuickOpen: () => null,
}));
vi.mock('../../polls/presenter/PollPanel', () => ({ PollPanel: () => null }));
vi.mock('../../openResponses/presenter/PresenterOpenPanel', () => ({
  PresenterOpenPanel: () => null,
}));
vi.mock('../../presentation/presenter/PresenterTopBarLive', () => ({
  PresenterTopBarLive: () => null,
}));
vi.mock('../../qa/presenter/QuestionsToolBar', () => ({ QuestionsToolBar: () => null }));
vi.mock('../../presentation/presenter/NotesPanel', () => ({ NotesPanel: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

beforeEach(() => {
  seen.clock = undefined;
  seen.state = receivedCountdown({
    ...presentationState({ slide: 8, step: 0 }),
    countdown: runningWith(90_000),
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('the presenter window’s Now preview', () => {
  it('follows the countdown', async () => {
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/decks/d/present?window=1']}>
          <PresenterPage />
        </MemoryRouter>,
      ),
    );

    expect((seen.clock as SlideClock | null | undefined)?.phase).toBe('running');
  });
});
