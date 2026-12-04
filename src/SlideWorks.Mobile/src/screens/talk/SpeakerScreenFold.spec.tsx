import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { COLUMN_MAX_WIDTH } from '@slideworks/core/layout/foldLayout';
import { SPEAKER_LAYOUT_KEY, useSpeakerLayoutPick } from '../../speaker/useSpeakerLayoutPick';
import { kvStoreModule } from '../../test-support/nativeMocks';
import { renderScreen } from '../../test-support/renderScreen';
import type { DeviceName } from '../../test-support/deviceSizes';
import {
  aCaptionsSnapshot,
  fakeCaptionsController,
  fakeModelStore,
  fakeSpeakerHubLease,
  fakeSpeakerSession,
} from '../../test-support/liveSpeech/fakes';
import {
  aPresenterView,
  aSpeakerState,
  aSpeechModels,
} from '../../test-support/liveSpeech/builders';
import { createCaptionsController } from '../../captions/createCaptionsController';
import { fakeApi } from '../../test-support/fakeApi';
import { talkTestIds } from './testIds';
import { SpeakerScreen } from './SpeakerScreen';

jest.mock('@slideworks/core/liveSpeech/speakerView', () => ({
  getSpeakerView: jest.fn(() => new Promise(() => undefined)),
}));

// Counts how often each wrapped part mounts: a part that moves to a new parent mounts again (D8).
const mockMounts: Record<string, number> = {};
function mockCountMounts(name: string, modulePath: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require('react') as typeof import('react');
  const actual = jest.requireActual(modulePath) as Record<string, (props: object) => unknown>;
  return {
    ...actual,
    [name]: (props: object) => {
      useEffect(() => {
        mockMounts[name] = (mockMounts[name] ?? 0) + 1;
      }, []);
      return actual[name](props);
    },
  };
}
jest.mock('./parts/SlideView', () => mockCountMounts('SlideView', './parts/SlideView'));
jest.mock('./parts/StatusBar', () => mockCountMounts('StatusBar', './parts/StatusBar'));

type ReactTestInstance = ReturnType<typeof screen.getByTestId>;

const DECK = '7Kq2abcdEFGH';

function ancestors(node: ReactTestInstance): ReactTestInstance[] {
  const chain: ReactTestInstance[] = [];
  for (let at: ReactTestInstance | null = node; at !== null; at = at.parent) chain.push(at);
  return chain;
}

// How two placed parts sit: the lowest View holding both, its direction, and which one comes first in it.
function placement(aId: string, bId: string) {
  const a = ancestors(screen.getByTestId(aId));
  const b = ancestors(screen.getByTestId(bId));
  const common = a.find((node) => b.includes(node) && typeof node.type === 'string');
  if (!common) throw new Error('no common View');
  const flat = StyleSheet.flatten(common.props.style) as { flexDirection?: string } | undefined;
  const indexIn = (chain: ReactTestInstance[]) => {
    const branch = chain[chain.indexOf(common) - 1];
    return common.children.indexOf(branch);
  };
  return {
    direction: flat?.flexDirection ?? 'column',
    aFirst: indexIn(a) < indexIn(b),
  };
}

// Lets the corrections query land inside act.
const settle = async (server: ReturnType<typeof stubCorrections>) => {
  await waitFor(() => expect(server.callsTo(`GET /api/decks/${DECK}/corrections`)).toHaveLength(1));
  await act(async () => undefined);
  await act(async () => undefined);
};

// The corrections list (not under test here) answers empty; the screen reads it once.
function stubCorrections() {
  return fakeApi({
    [`GET /api/decks/${DECK}/corrections`]: { corrections: [], suggestions: [], max: 100 },
  });
}

// Counts how often the screen subscribes to the controller: a remounted screen subscribes again.
function countSubscriptions(captions: ReturnType<typeof fakeCaptionsController>) {
  const subscribe = captions.subscribe;
  let count = 0;
  captions.subscribe = (listener) => {
    count += 1;
    return subscribe(listener);
  };
  return () => count;
}

const model = (id: string, purpose: 'stt' | 'vad', languages: string[]) => ({
  ...aSpeechModels().models[0],
  id,
  purpose,
  languages,
});
const ready = (id: string, purpose: 'stt' | 'vad') => ({
  id,
  purpose,
  lang: null,
  state: 'ready' as const,
  bytes: 1,
  receivedBytes: 1,
  error: null,
});

const speaker = (props: Parameters<typeof fakeSpeakerSession>[0] = {}) => fakeSpeakerSession(props);

async function mount(
  device: DeviceName,
  session = speaker(),
  captions = fakeCaptionsController(aCaptionsSnapshot()),
) {
  const server = stubCorrections();
  const rendered = await renderScreen(<SpeakerScreen deckId={DECK} />, {
    device,
    liveSpeech: { session, captions },
  });
  await settle(server);
  return { ...rendered, session, captions };
}

describe('SpeakerScreen on unfolded screens', () => {
  beforeEach(() => {
    kvStoreModule.default.removeItemSync(SPEAKER_LAYOUT_KEY);
    for (const key of Object.keys(mockMounts)) delete mockMounts[key];
  });

  it('SpeakerScreen_WhenDuoOpen_ShouldShowThePresenterViewSideBySide', async () => {
    await mount('duoOpen');

    expect(placement(talkTestIds.slideView, talkTestIds.navForward)).toEqual({
      direction: 'row',
      aFirst: true,
    });
    expect(placement(talkTestIds.notes, talkTestIds.navForward)).toEqual({
      direction: 'row',
      aFirst: true,
    });
    expect(placement(talkTestIds.slideView, talkTestIds.notes).direction).toBe('column');
    expect(screen.queryByTestId(`${talkTestIds.root}-column`)).toBeNull();
  });

  it.each(['foldUpright', 'duoUpright'] as const)(
    'SpeakerScreen_WhenFoldUpright_ShouldStackThePresenterView (%s)',
    async (device) => {
      await mount(device);

      // The slide is across the top; next and notes sit side by side under it, the ticker and controls side by side
      // under those.
      expect(placement(talkTestIds.slideView, talkTestIds.notes)).toEqual({
        direction: 'column',
        aFirst: true,
      });
      expect(placement(talkTestIds.slideView, talkTestIds.navForward)).toEqual({
        direction: 'column',
        aFirst: true,
      });
      expect(placement(talkTestIds.nextRow, talkTestIds.notes)).toEqual({
        direction: 'row',
        aFirst: true,
      });
      expect(placement(talkTestIds.ticker, talkTestIds.navForward)).toEqual({
        direction: 'row',
        aFirst: true,
      });
    },
  );

  it('SpeakerScreen_WhenFoldSideways_ShouldShowThePresenterViewSideBySide', async () => {
    await mount('foldWide');

    expect(placement(talkTestIds.slideView, talkTestIds.navForward)).toEqual({
      direction: 'row',
      aFirst: true,
    });
    expect(placement(talkTestIds.notes, talkTestIds.ticker)).toEqual({
      direction: 'row',
      aFirst: true,
    });
  });

  it('SpeakerScreen_WhenPhoneLayoutPicked_ShouldUseTheCentredColumn', async () => {
    kvStoreModule.default.setItemSync(SPEAKER_LAYOUT_KEY, 'phone');
    await mount('duoOpen');

    const column = StyleSheet.flatten(
      screen.getByTestId(`${talkTestIds.root}-column`).props.style,
    ) as { maxWidth: number };
    expect(column.maxWidth).toBeLessThanOrEqual(COLUMN_MAX_WIDTH);
    // The phone's order: slide, next, notes, ticker, then the controls, in one column.
    expect(placement(talkTestIds.slideView, talkTestIds.navForward).direction).toBe('column');
    expect(placement(talkTestIds.notes, talkTestIds.navForward).direction).toBe('column');
  });

  it.each(['phone', 'duoCover', 'iPhoneSE'] as const)(
    'SpeakerScreen_WhenPhone_ShouldRenderAsBuilt (%s)',
    async (device) => {
      await mount(device);

      expect(screen.queryByTestId(`${talkTestIds.root}-column`)).toBeNull();
      expect(placement(talkTestIds.slideView, talkTestIds.navForward).direction).toBe('column');
    },
  );

  it('SpeakerScreen_WhenPhoneWithThePresenterPick_ShouldIgnoreThePick', async () => {
    kvStoreModule.default.setItemSync(SPEAKER_LAYOUT_KEY, 'presenter');
    await mount('phone');

    expect(placement(talkTestIds.slideView, talkTestIds.navForward).direction).toBe('column');
  });

  it('SpeakerScreen_WhenUnfoldedMidSentence_ShouldKeepTheMic', async () => {
    const captions = fakeCaptionsController(
      aCaptionsSnapshot({ state: 'live', ticker: '… day. And when something breaks' }),
    );
    const subscriptions = countSubscriptions(captions);
    const { rerenderAt } = await mount('duoCover', speaker(), captions);
    await act(() => captions.start());

    await rerenderAt('duoOpen');

    expect(subscriptions()).toBe(1);
    expect(captions.calls.filter((call) => call.method === 'start')).toHaveLength(1);
    expect(captions.calls.filter((call) => call.method === 'stop')).toHaveLength(0);
    expect(screen.getByTestId(talkTestIds.tickerText)).toHaveTextContent(
      '… day. And when something breaks',
    );
    await rerenderAt('duoCover');
    expect(captions.calls.map((call) => call.method)).not.toContain('stop');
    expect(screen.getByTestId(talkTestIds.tickerText)).toHaveTextContent(
      '… day. And when something breaks',
    );
  });

  it('SpeakerScreen_WhenLayoutPickedMidTalk_ShouldKeepTheMic', async () => {
    const captions = fakeCaptionsController(
      aCaptionsSnapshot({ state: 'live', ticker: 'still talking' }),
    );
    function Switch() {
      const { setPick } = useSpeakerLayoutPick();
      pickPhone = () => setPick('phone');
      return null;
    }
    let pickPhone: () => void = () => undefined;
    const subscriptions = countSubscriptions(captions);
    const session = speaker();
    const server = stubCorrections();
    const rendered = await renderScreen(
      <>
        <Switch />
        <SpeakerScreen deckId={DECK} />
      </>,
      { device: 'duoOpen', liveSpeech: { session, captions } },
    );
    await settle(server);
    await act(() => captions.start());
    expect(placement(talkTestIds.slideView, talkTestIds.navForward).direction).toBe('row');

    await act(async () => pickPhone());

    expect(screen.getByTestId(`${talkTestIds.root}-column`)).toBeTruthy();
    expect(subscriptions()).toBe(1);
    expect(captions.calls.map((call) => call.method)).toEqual(['start']);
    expect(session.calls).toEqual([]);
    expect(screen.getByTestId(talkTestIds.tickerText)).toHaveTextContent('still talking');
    expect(rendered.runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).toBe('phone');
  });

  it.each([
    ['phone', 'duoOpen'],
    ['duoOpen', 'duoUpright'],
    ['duoUpright', 'duoOpen'],
  ] as const)(
    'SpeakerScreen_WhenFoldedOrRotated_ShouldKeepTheSlideAndStatusMounted (%s to %s)',
    async (from, to) => {
      const { rerenderAt } = await mount(from);
      expect(mockMounts).toEqual({ SlideView: 1, StatusBar: 1 });

      await rerenderAt(to);

      expect(mockMounts).toEqual({ SlideView: 1, StatusBar: 1 });
    },
  );

  it('SpeakerScreen_WhenLayoutPickedWhileUnfolded_ShouldKeepTheSlideAndStatusMounted', async () => {
    let pickPhone: () => void = () => undefined;
    function Switch() {
      const { setPick } = useSpeakerLayoutPick();
      pickPhone = () => setPick('phone');
      return null;
    }
    const server = stubCorrections();
    await renderScreen(
      <>
        <Switch />
        <SpeakerScreen deckId={DECK} />
      </>,
      {
        device: 'duoOpen',
        liveSpeech: { session: speaker(), captions: fakeCaptionsController(aCaptionsSnapshot()) },
      },
    );
    await settle(server);
    expect(mockMounts).toEqual({ SlideView: 1, StatusBar: 1 });

    await act(async () => pickPhone());

    expect(screen.getByTestId(`${talkTestIds.root}-column`)).toBeTruthy();
    expect(mockMounts).toEqual({ SlideView: 1, StatusBar: 1 });
  });

  it('SpeakerScreen_WhenConnectingUnfolded_ShouldShowTheStateCentred', async () => {
    await mount('duoOpen', speaker({ view: null, state: null, status: 'connecting' }));

    expect(screen.getByTestId(talkTestIds.connecting)).toBeTruthy();
    expect(screen.queryByTestId(talkTestIds.navForward)).toBeNull();
  });

  it('SpeakerScreen_WhenNotFoundUnfolded_ShouldShowTheStateCentred', async () => {
    await mount('foldUpright', speaker({ status: 'notFound' }));

    expect(screen.getByTestId(talkTestIds.notYours)).toBeTruthy();
    expect(screen.queryByTestId(talkTestIds.slideView)).toBeNull();
  });

  it('SpeakerScreen_WhenCaptionsFailInThePresenterView_ShouldReopenSetupAsASideSheet', async () => {
    // The real controller over a speech engine that cannot start: the failure comes from pressing Start.
    const models = fakeModelStore(
      [model('vad', 'vad', []), model('en', 'stt', ['en'])],
      [ready('vad', 'vad'), ready('en', 'stt')],
    );
    const engineStarts: string[][] = [];
    const captions = createCaptionsController({
      hub: fakeSpeakerHubLease(),
      deckId: () => DECK,
      models,
      createEngine: (_models, languages) => {
        engineStarts.push(languages);
        return Promise.reject(new Error('The speech engine could not load.'));
      },
      mic: { check: () => Promise.resolve('granted'), request: () => Promise.resolve('granted') },
      microphones: { list: () => [], saved: () => null, save: () => undefined },
      onAppState: () => () => undefined,
      now: () => Date.now(),
    });
    const server = stubCorrections();
    await renderScreen(<SpeakerScreen deckId={DECK} />, {
      device: 'duoOpen',
      liveSpeech: { session: speaker(), captions, modelStore: models },
    });
    await settle(server);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionSubtitles));
    expect(screen.getByTestId(`${talkTestIds.setupSheet}-panel-side`)).toBeTruthy();
    // Setup shows the microphone tip first; the Start button is behind it.
    await fireEvent.press(screen.getByTestId(talkTestIds.micTipGotIt));

    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));

    await waitFor(() =>
      expect(screen.getByTestId(talkTestIds.setupError)).toHaveTextContent(
        'The speech engine could not load.',
      ),
    );
    expect(engineStarts).toEqual([['en']]);
    expect(captions.snapshot().state).toBe('off');
    expect(screen.getByTestId(`${talkTestIds.setupSheet}-panel-side`)).toBeTruthy();
  });

  it.each(['presenter', 'phone'] as const)(
    'SpeakerScreen_WhenAnotherPhoneHoldsControl_ShouldShowTheBannerInBothLayouts (%s)',
    async (pick) => {
      kvStoreModule.default.setItemSync(SPEAKER_LAYOUT_KEY, pick);
      await mount(
        'duoOpen',
        speaker({ control: { mine: false, name: 'Sam Lee', handedCaptions: false } }),
      );

      expect(screen.getByTestId(talkTestIds.controlBanner)).toBeTruthy();
      expect(screen.getByTestId(talkTestIds.navForward).props.accessibilityState.disabled).toBe(
        true,
      );
    },
  );

  it('SpeakerScreen_WhenOnTheLastSlideInThePresenterView_ShouldShowTheEndOfTheDeck', async () => {
    const view = aPresenterView();
    await mount(
      'foldWide',
      speaker({ view, state: aSpeakerState({ slide: view.slides.length, step: 0 }) }),
    );

    expect(screen.getByTestId(talkTestIds.nextHeadline)).toHaveTextContent('End of the deck');
    expect(screen.queryByTestId(talkTestIds.nextPicture)).toBeNull();
    expect(screen.getByTestId(talkTestIds.slideView)).toBeTruthy();
  });

  it('SpeakerScreen_WhenTheSubtitlesSheetIsOpenWhileUnfolding_ShouldStayOpen', async () => {
    const captions = fakeCaptionsController(aCaptionsSnapshot({ state: 'live' }));
    const { rerenderAt } = await mount('duoCover', speaker(), captions);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionSubtitles));
    expect(screen.getByTestId(`${talkTestIds.subtitlesSheet}-panel-bottom`)).toBeTruthy();

    await rerenderAt('duoOpen');

    expect(screen.getByTestId(`${talkTestIds.subtitlesSheet}-panel-side`)).toBeTruthy();
    expect(captions.calls.map((call) => call.method)).not.toContain('stop');
  });
});
