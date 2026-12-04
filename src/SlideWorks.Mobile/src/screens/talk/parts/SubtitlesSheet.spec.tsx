import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { aCaptionsSnapshot } from '../../../test-support/liveSpeech/fakes';
import { languageName } from '../../../speech/languageName';
import { talkTestIds } from '../testIds';
import type { SubtitlesSheetProps } from './props';
import { SubtitlesSheet } from './SubtitlesSheet';

function props(overrides: Partial<SubtitlesSheetProps> = {}): SubtitlesSheetProps {
  return {
    visible: true,
    captions: aCaptionsSnapshot({ state: 'live' }),
    available: [
      { lang: 'en', modelId: 'm-en', state: 'ready' },
      { lang: 'th', modelId: 'm-th', state: 'missing' },
    ],
    reading: [],
    bigScreen: false,
    screenLanguage: null,
    screenLanguages: [],
    corrections: { status: 'ready', items: [] },
    disabled: false,
    onStart: jest.fn(),
    onPause: jest.fn(),
    onResume: jest.fn(),
    onStop: jest.fn(),
    onSetListening: jest.fn(),
    onSetKeepTranscript: jest.fn(),
    onSetBigScreen: jest.fn(),
    onSetScreenLanguage: jest.fn(),
    onSetMicrophone: jest.fn(),
    onOpenSetup: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
}

describe('SubtitlesSheet', () => {
  it('SubtitlesSheet_WhenTipsTappedUnderPhoneMic_ShouldShowTipThenReturnOnGotIt', async () => {
    const p = props({
      captions: aCaptionsSnapshot({
        state: 'live',
        microphones: [{ id: 'b1', name: 'This phone', kind: 'phone' }],
      }),
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.micLineTips));
    expect(screen.getByTestId(talkTestIds.micTip)).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.subtitlesMic('auto'))).toBeNull();
    expect(screen.queryByTestId(`${talkTestIds.subtitlesSheet}-title`)).toBeNull();
    await fireEvent.press(screen.getByTestId(talkTestIds.micTipGotIt));
    expect(screen.queryByTestId(talkTestIds.micTip)).toBeNull();
    expect(screen.getByTestId(talkTestIds.subtitlesMic('auto'))).toBeOnTheScreen();
  });

  it('SubtitlesSheet_WhenABluetoothMicIsTapped_ShouldChooseIt', async () => {
    const p = props({
      captions: aCaptionsSnapshot({
        state: 'live',
        microphones: [
          { id: 'b1', name: 'This phone', kind: 'phone' },
          { id: 'bt7', name: 'Rode Wireless GO', kind: 'bluetooth' },
        ],
      }),
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesMic('auto'))).toBeChecked();
    await fireEvent.press(
      screen.getByTestId(talkTestIds.subtitlesMic('bluetooth-Rode Wireless GO')),
    );
    expect(p.onSetMicrophone).toHaveBeenCalledWith({ name: 'Rode Wireless GO', kind: 'bluetooth' });
  });

  it('SubtitlesSheet_WhenPauseTapped_ShouldPauseController', async () => {
    const p = props();
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesPause));
    expect(p.onPause).toHaveBeenCalledTimes(1);
  });

  it('SubtitlesSheet_WhenBigScreenToggled_ShouldCallSessionSetBigScreen', async () => {
    const p = props();
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent(screen.getByTestId(talkTestIds.subtitlesBigScreen), 'valueChange', true);
    expect(p.onSetBigScreen).toHaveBeenCalledWith(true);
  });

  it('SubtitlesSheet_WhenBigScreenOnWithLanguages_ShouldOfferAsSpokenAndEachLanguage', async () => {
    const p = props({ bigScreen: true, screenLanguage: null, screenLanguages: ['en', 'th'] });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesScreenLanguage('heard'))).toBeChecked();
    expect(screen.getByTestId(talkTestIds.subtitlesScreenLanguage('th'))).toHaveTextContent(
      languageName('th'),
    );
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesScreenLanguage('th')));
    expect(p.onSetScreenLanguage).toHaveBeenCalledWith('th');
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesScreenLanguage('heard')));
    expect(p.onSetScreenLanguage).toHaveBeenLastCalledWith(null);
  });

  it('SubtitlesSheet_WhenScreenShowsThai_ShouldSayItUnderTheSwitch', async () => {
    await renderScreen(
      <SubtitlesSheet
        {...props({ bigScreen: true, screenLanguage: 'th', screenLanguages: ['en', 'th'] })}
      />,
    );
    expect(screen.getByTestId(talkTestIds.subtitlesScreenLanguage('th'))).toBeChecked();
    expect(
      screen.getByText(`On: lines in ${languageName('th')}, above the join bar`),
    ).toBeOnTheScreen();
  });

  it('SubtitlesSheet_WhenBigScreenOff_ShouldHideTheLanguages', async () => {
    await renderScreen(
      <SubtitlesSheet {...props({ bigScreen: false, screenLanguages: ['en', 'th'] })} />,
    );
    expect(screen.queryByTestId(talkTestIds.subtitlesScreenLanguage('heard'))).toBeNull();
  });

  it('SubtitlesSheet_WhenDeckHasNoTranslationLanguages_ShouldHideTheLanguages', async () => {
    await renderScreen(<SubtitlesSheet {...props({ bigScreen: true, screenLanguages: [] })} />);
    expect(screen.queryByTestId(talkTestIds.subtitlesScreenLanguage('heard'))).toBeNull();
  });

  it('SubtitlesSheet_WhenDisabled_ShouldNotPauseOrResume', async () => {
    const p = props({ disabled: true });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesPause));
    expect(p.onPause).not.toHaveBeenCalled();
  });

  it('SubtitlesSheet_WhenPaused_ShouldResume', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'paused', pausedBy: 'speaker' }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesResume));
    expect(p.onResume).toHaveBeenCalledTimes(1);
  });

  it('SubtitlesSheet_WhenOffline_ShouldOfferPauseNotResume', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'offline' }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.queryByTestId(talkTestIds.subtitlesResume)).toBeNull();
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesPause));
    expect(p.onPause).toHaveBeenCalledTimes(1);
  });

  it('SubtitlesSheet_WhenHandedOver_ShouldNotResumeOrStop', async () => {
    const p = props({
      captions: aCaptionsSnapshot({ state: 'paused', pausedBy: 'handedOver' }),
      disabled: true,
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesResume));
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesStop));
    expect(p.onResume).not.toHaveBeenCalled();
    expect(p.onStop).not.toHaveBeenCalled();
  });

  it('SubtitlesSheet_WhenDisabled_ShouldNotStop', async () => {
    const p = props({ disabled: true });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesStop));
    expect(p.onStop).not.toHaveBeenCalled();
  });

  it('SubtitlesSheet_WhenDisabled_ShouldStillSwitchBigScreen', async () => {
    const p = props({ disabled: true });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent(screen.getByTestId(talkTestIds.subtitlesBigScreen), 'valueChange', true);
    expect(p.onSetBigScreen).toHaveBeenCalledWith(true);
  });

  it('SubtitlesSheet_WhenReadyChipTapped_ShouldToggleListening', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'live', listening: ['en'] }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesListening('en')));
    expect(p.onSetListening).toHaveBeenCalledWith([]);
  });

  it('SubtitlesSheet_WhenModelNotReady_ShouldNotSelectLanguage', async () => {
    const p = props();
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.subtitlesListening('th')));
    expect(p.onSetListening).not.toHaveBeenCalled();
  });

  it('SubtitlesSheet_WhenKeepTranscriptToggled_ShouldCallOnSetKeepTranscript', async () => {
    const p = props();
    await renderScreen(<SubtitlesSheet {...p} />);
    await fireEvent(screen.getByTestId(talkTestIds.subtitlesKeepTranscript), 'valueChange', true);
    expect(p.onSetKeepTranscript).toHaveBeenCalledWith(true);
  });

  it('SubtitlesSheet_WhenLinesHeardAndReading_ShouldShowThem', async () => {
    const p = props({
      captions: aCaptionsSnapshot({ state: 'live', heard: [{ seq: 7, lang: 'th', text: 'x' }] }),
      reading: [{ code: 'th', count: 2, listeners: 0 }],
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesHeard(7))).toBeOnTheScreen();
    expect(screen.getByTestId(talkTestIds.subtitlesReading)).toHaveTextContent(
      `Reading ${languageName('th')} 2`,
    );
  });

  it('SubtitlesSheet_WhenGuestsListen_ShouldShowHeadphoneCounts', async () => {
    const p = props({
      reading: [
        { code: 'en', count: 31, listeners: 0 },
        { code: 'th', count: 9, listeners: 4 },
        { code: 'ja', count: 5, listeners: 1 },
      ],
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesReading)).toHaveTextContent(
      `Reading EN 31 · ${languageName('th')} 9 (🎧 4) · ${languageName('ja')} 5 (🎧 1)`,
    );
  });

  it('SubtitlesSheet_WhenNothingHeardYet_ShouldReserveTheBoxWithAHint', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'live', heard: [] }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesHeardBox)).toBeOnTheScreen();
    expect(screen.getByTestId(talkTestIds.subtitlesHeardEmpty)).toBeOnTheScreen();
  });

  it('SubtitlesSheet_WhenLinesOfAnyLength_ShouldGiveEveryRowTheSameHeight', async () => {
    const long =
      'It is going back and forth between English and Thai, and then back again. '.repeat(4);
    const rowHeights = async (heard: { seq: number; lang: string; text: string }[]) => {
      await renderScreen(
        <SubtitlesSheet {...props({ captions: aCaptionsSnapshot({ state: 'live', heard }) })} />,
      );
      return [0, 1, 2, 3].map((index) => {
        const row = screen.queryByTestId(talkTestIds.subtitlesHeardRow(index));
        return row ? (StyleSheet.flatten(row.props.style) as { height?: number }).height : null;
      });
    };
    const empty = await rowHeights([]);
    const full = await rowHeights([
      { seq: 1, lang: 'en', text: 'hi' },
      { seq: 2, lang: 'th', text: long },
      { seq: 3, lang: 'en', text: long },
    ]);
    // HEARD_LINES rows, each the same height whatever its line's length, and no fourth row.
    expect(empty[3]).toBeNull();
    expect(full[3]).toBeNull();
    const heights = [...empty.slice(0, 3), ...full.slice(0, 3)];
    expect(new Set(heights).size).toBe(1);
    expect(heights[0]).toBeGreaterThan(0);
    expect(screen.queryByTestId(talkTestIds.subtitlesHeardEmpty)).toBeNull();
  });

  it('SubtitlesSheet_WhenLive_ShouldShowLivePillHeardTagAndPause', async () => {
    const p = props({
      captions: aCaptionsSnapshot({ state: 'live', heard: [{ seq: 3, lang: 'en', text: 'hi' }] }),
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesPill('live'))).toBeOnTheScreen();
    expect(screen.getByTestId(talkTestIds.subtitlesHeardTag(3))).toHaveTextContent(
      languageName('en'),
    );
    expect(screen.getByTestId(talkTestIds.subtitlesPause)).toBeOnTheScreen();
  });

  it('SubtitlesSheet_WhenPaused_ShouldShowPausedPillAndResume', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'paused', pausedBy: 'speaker' }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.subtitlesPill('paused'))).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.subtitlesPause)).toBeNull();
  });

  it('SubtitlesSheet_WhenOneLanguage_ShouldNotExplainTheSurerModel', async () => {
    const p = props({ captions: aCaptionsSnapshot({ state: 'live', listening: ['en'] }) });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.queryByTestId(talkTestIds.subtitlesSurerModel)).toBeNull();
  });

  it('SubtitlesSheet_WhenStopped_ShouldNotShowLiveOrPause', async () => {
    const p = props({
      captions: aCaptionsSnapshot({ state: 'off', heard: [{ seq: 1, lang: 'th', text: 'x' }] }),
    });
    await renderScreen(<SubtitlesSheet {...p} />);
    expect(screen.queryByTestId(talkTestIds.subtitlesPill('live'))).toBeNull();
    expect(screen.queryByTestId(talkTestIds.subtitlesPause)).toBeNull();
    expect(screen.queryByTestId(talkTestIds.subtitlesStop)).toBeNull();
    expect(screen.getByTestId(talkTestIds.subtitlesHeardTag(1))).toHaveTextContent(
      languageName('th'),
    );
    expect(screen.getByTestId(talkTestIds.subtitlesBigScreen)).toBeOnTheScreen();
  });

  it('SubtitlesSheet_WhenClosed_ShouldRenderRootOnly', async () => {
    await renderScreen(<SubtitlesSheet {...props({ visible: false })} />);
    expect(screen.getByTestId(talkTestIds.subtitlesSheet)).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.subtitlesBigScreen)).toBeNull();
  });

  it('SubtitlesSheet_WhenCorrectionsReady_ShouldListEachPairReadOnly', async () => {
    await renderScreen(
      <SubtitlesSheet
        {...props({
          corrections: {
            status: 'ready',
            items: [
              { heard: 'cube control', meant: 'kubectl' },
              { heard: 'post gress', meant: 'Postgres' },
            ],
          },
        })}
      />,
    );
    expect(screen.getByText('Corrections')).toBeTruthy();
    expect(screen.getByText('cube control → kubectl')).toBeTruthy();
    expect(screen.getByText('post gress → Postgres')).toBeTruthy();
    expect(screen.queryByText(/No corrections/)).toBeNull();
  });

  it('SubtitlesSheet_WhenCorrectionsEmpty_ShouldPointToTheWeb', async () => {
    await renderScreen(<SubtitlesSheet {...props()} />);
    expect(screen.getByText('No corrections. Add them on the deck page on the web.')).toBeTruthy();
  });

  it('SubtitlesSheet_WhenCorrectionsFailed_ShouldSayTheyCouldNotBeLoaded', async () => {
    await renderScreen(
      <SubtitlesSheet {...props({ corrections: { status: 'failed', items: [] } })} />,
    );
    expect(screen.getByText("Corrections couldn't be loaded.")).toBeTruthy();
    expect(screen.queryByText(/No corrections/)).toBeNull();
  });

  it('SubtitlesSheet_WhenCorrectionsLoading_ShouldShowOnlyTheHeading', async () => {
    await renderScreen(
      <SubtitlesSheet {...props({ corrections: { status: 'loading', items: [] } })} />,
    );
    expect(screen.getByText('Corrections')).toBeTruthy();
    expect(screen.queryByText(/No corrections|couldn't be loaded/)).toBeNull();
  });
});
