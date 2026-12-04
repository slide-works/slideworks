import { act, screen, waitFor } from '@testing-library/react-native';
import { renderScreen } from '../../test-support/renderScreen';
import {
  aCaptionsSnapshot,
  fakeCaptionsController,
  fakeModelStore,
  fakeSpeakerSession,
} from '../../test-support/liveSpeech/fakes';
import { fakeApi } from '../../test-support/fakeApi';
import { talkTestIds } from './testIds';
import { SpeakerScreen } from './SpeakerScreen';

const PARTS = [
  talkTestIds.statusBar,
  talkTestIds.slideView,
  talkTestIds.nextRow,
  talkTestIds.nextPicture,
  talkTestIds.notes,
  talkTestIds.ticker,
  talkTestIds.navButtons,
  talkTestIds.actionRow,
  talkTestIds.slidesSheet,
  talkTestIds.subtitlesSheet,
  talkTestIds.setupSheet,
];

// Records the props each wrapped part last received, so a spec can assert what the composition passes.
const mockReceived: Record<string, Record<string, unknown>> = {};
function mockRecordProps(name: string, modulePath: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const actual = jest.requireActual(modulePath) as Record<string, (props: object) => unknown>;
  return {
    ...actual,
    [name]: (props: Record<string, unknown>) => {
      mockReceived[name] = props;
      return actual[name](props);
    },
  };
}
jest.mock('./parts/NavButtons', () => mockRecordProps('NavButtons', './parts/NavButtons'));
jest.mock('./parts/StatusBar', () => mockRecordProps('StatusBar', './parts/StatusBar'));
jest.mock('./parts/SlidesSheet', () => mockRecordProps('SlidesSheet', './parts/SlidesSheet'));
jest.mock('./parts/SubtitlesSheet', () =>
  mockRecordProps('SubtitlesSheet', './parts/SubtitlesSheet'),
);
jest.mock('./parts/SetupSheet', () => mockRecordProps('SetupSheet', './parts/SetupSheet'));
jest.mock('./parts/ActionRow', () => mockRecordProps('ActionRow', './parts/ActionRow'));
jest.mock('./parts/ResumeBanner', () => mockRecordProps('ResumeBanner', './parts/ResumeBanner'));

describe('SpeakerScreen', () => {
  beforeEach(() => {
    for (const key of Object.keys(mockReceived)) delete mockReceived[key];
  });

  it('places every part', async () => {
    const session = fakeSpeakerSession({
      control: { mine: false, name: 'Sam Lee', handedCaptions: false },
    });
    const captions = fakeCaptionsController(
      aCaptionsSnapshot({ state: 'paused', pausedBy: 'leftApp' }),
    );
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session, captions, modelStore: fakeModelStore([], []) },
    });

    for (const id of [...PARTS, talkTestIds.resumeBanner, talkTestIds.controlBanner])
      expect(screen.getByTestId(id)).toBeTruthy();
  });

  it('hides the control banner while this phone is in control', async () => {
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession(),
        captions: fakeCaptionsController(aCaptionsSnapshot()),
      },
    });
    expect(screen.queryByTestId(talkTestIds.controlBanner)).toBeNull();
    expect(screen.queryByTestId(talkTestIds.resumeBanner)).toBeNull();
  });

  it.each([
    ['another phone, with a name, holds control', { mine: false, name: 'Sam Lee' }, true],
    ['another phone, with no name, holds control', { mine: false, name: null }, false],
  ])('shows the control banner only while %s', async (_name, control, shown) => {
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession({ control: { ...control, handedCaptions: false } }),
        captions: fakeCaptionsController(aCaptionsSnapshot()),
      },
    });
    expect(screen.queryByTestId(talkTestIds.controlBanner) !== null).toBe(shown);
  });

  it.each([
    ['another phone holds control', false, true],
    ['this phone holds control', true, false],
  ])('passes disabled to the gated parts when %s', async (_name, mine, disabled) => {
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession({ control: { mine, name: 'Sam Lee', handedCaptions: false } }),
        captions: fakeCaptionsController(
          aCaptionsSnapshot({ state: 'paused', pausedBy: 'leftApp' }),
        ),
      },
    });
    for (const part of ['StatusBar', 'SlidesSheet', 'SetupSheet', 'ResumeBanner'])
      expect([part, mockReceived[part]?.disabled]).toEqual([part, disabled]);
  });

  it.each([
    ['live and in control', 'live', true, false],
    ['reconnecting and in control', 'reconnecting', true, true],
    ['connecting and in control', 'connecting', true, true],
    ['live and not in control', 'live', false, true],
  ] as const)('disables navigation when %s: %s', async (_name, status, mine, disabled) => {
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession({
          status,
          control: { mine, name: 'Sam Lee', handedCaptions: false },
        }),
        captions: fakeCaptionsController(aCaptionsSnapshot()),
      },
    });
    for (const part of ['NavButtons', 'SlidesSheet'])
      expect([part, mockReceived[part]?.disabled]).toEqual([part, disabled]);
  });

  it('gives the sheets the reading-in counts, languages, setter and start error', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ error: 'no mic' }));
    const session = fakeSpeakerSession({ reading: [{ code: 'th', count: 2, listeners: 0 }] });
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session, captions },
    });
    expect(mockReceived.SubtitlesSheet?.reading).toEqual([{ code: 'th', count: 2, listeners: 0 }]);
    expect(mockReceived.SetupSheet?.available).toEqual(mockReceived.SubtitlesSheet?.available);
    expect(mockReceived.SetupSheet?.error).toBe('no mic');
    expect(mockReceived.SetupSheet?.onSetListening).toBe(captions.setListening);
  });

  it.each([
    ['StatusBar', 'off'],
    ['ActionRow', 'needsSetup'],
  ] as const)(
    'Subtitles_WhenCaptionsAreNotStarted_ShouldOpenSetup (%s, %s)',
    async (part, state) => {
      await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
        liveSpeech: {
          session: fakeSpeakerSession(),
          captions: fakeCaptionsController(aCaptionsSnapshot({ state })),
        },
      });
      await act(() => (mockReceived[part]?.onOpenSubtitles as () => void)());

      expect(mockReceived.SetupSheet?.visible).toBe(true);
      expect(mockReceived.SubtitlesSheet?.visible).toBe(false);
    },
  );

  it.each(['StatusBar', 'ActionRow'])(
    'Subtitles_WhenCaptionsAreLive_ShouldOpenSubtitles (%s)',
    async (part) => {
      await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
        liveSpeech: {
          session: fakeSpeakerSession(),
          captions: fakeCaptionsController(aCaptionsSnapshot({ state: 'live' })),
        },
      });
      await act(() => (mockReceived[part]?.onOpenSubtitles as () => void)());

      expect(mockReceived.SubtitlesSheet?.visible).toBe(true);
      expect(mockReceived.SetupSheet?.visible).toBe(false);
    },
  );

  it('SetupSheet_WhenCaptionsStart_ShouldClose', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ state: 'off' }));
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session: fakeSpeakerSession(), captions },
    });
    await act(() => (mockReceived.StatusBar?.onOpenSubtitles as () => void)());
    expect(mockReceived.SetupSheet?.visible).toBe(true);

    await act(() => captions.set(aCaptionsSnapshot({ state: 'starting' })));

    expect(mockReceived.SetupSheet?.visible).toBe(false);
    expect(mockReceived.SubtitlesSheet?.visible).toBe(false);
  });

  it('SpeakerScreen_WhenStartFailsWithError_ShouldReopenSetup', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ state: 'off' }));
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session: fakeSpeakerSession(), captions },
    });
    await act(() => (mockReceived.StatusBar?.onOpenSubtitles as () => void)());
    await act(() => captions.set(aCaptionsSnapshot({ state: 'starting' })));
    expect(mockReceived.SetupSheet?.visible).toBe(false);

    await act(() => captions.set(aCaptionsSnapshot({ state: 'off', error: 'no mic' })));

    expect(mockReceived.SetupSheet?.visible).toBe(true);
    expect(mockReceived.SetupSheet?.error).toBe('no mic');
  });

  it('SpeakerScreen_WhenCaptionsGoOffWithoutError_ShouldNotReopenSetup', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ state: 'live' }));
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session: fakeSpeakerSession(), captions },
    });

    await act(() => captions.set(aCaptionsSnapshot({ state: 'off' })));

    expect(mockReceived.SetupSheet?.visible).toBe(false);
  });

  it('SpeakerScreen_WhenStoppedFromSubtitles_ShouldCloseTheSheet', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ state: 'live' }));
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session: fakeSpeakerSession(), captions },
    });
    await act(() => (mockReceived.ActionRow?.onOpenSubtitles as () => void)());
    expect(mockReceived.SubtitlesSheet?.visible).toBe(true);

    await act(() => captions.set(aCaptionsSnapshot({ state: 'off' })));

    expect(mockReceived.SubtitlesSheet?.visible).toBe(false);
    expect(mockReceived.SetupSheet?.visible).toBe(false);
  });

  it('passes the deck corrections it loaded to the subtitles sheet', async () => {
    const server = fakeApi({
      'GET /api/decks/7Kq2abcdEFGH/corrections': {
        corrections: [{ heard: 'cube control', meant: 'kubectl' }],
        suggestions: [],
        max: 100,
      },
    });
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession(),
        captions: fakeCaptionsController(aCaptionsSnapshot()),
      },
    });
    await waitFor(() =>
      expect(mockReceived.SubtitlesSheet?.corrections).toEqual({
        status: 'ready',
        items: [{ heard: 'cube control', meant: 'kubectl' }],
      }),
    );
    expect(server.callsTo('GET /api/decks/7Kq2abcdEFGH/corrections')).toHaveLength(1);
  });

  it('passes failed when the corrections cannot be loaded', async () => {
    fakeApi({
      'GET /api/decks/7Kq2abcdEFGH/corrections': { status: 500, body: { error: 'boom' } },
    });
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: {
        session: fakeSpeakerSession(),
        captions: fakeCaptionsController(aCaptionsSnapshot()),
      },
    });
    await waitFor(() =>
      expect(mockReceived.SubtitlesSheet?.corrections).toEqual({ status: 'failed', items: [] }),
    );
  });
});
