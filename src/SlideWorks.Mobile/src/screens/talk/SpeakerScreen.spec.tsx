import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../test-support/renderScreen';
import {
  aCaptionsSnapshot,
  fakeCaptionsController,
  fakeModelStore,
  fakeSpeakerSession,
} from '../../test-support/liveSpeech/fakes';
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

describe('SpeakerScreen', () => {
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

  it('shows who took control and takes it back', async () => {
    const session = fakeSpeakerSession({
      control: { mine: false, name: 'Sam Lee', handedCaptions: false },
    });
    await renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
      liveSpeech: { session, captions: fakeCaptionsController(aCaptionsSnapshot()) },
    });

    expect(screen.getByTestId(talkTestIds.controlBannerText)).toHaveTextContent(
      'Sam Lee took control',
    );
    fireEvent.press(screen.getByTestId(talkTestIds.controlBannerTake));
    expect(session.calls).toContainEqual({ method: 'takeControl', args: [] });
  });
});
