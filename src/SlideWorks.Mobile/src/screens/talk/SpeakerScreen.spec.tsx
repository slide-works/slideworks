import { screen } from '@testing-library/react-native';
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

  it('shows the control banner only while another phone, with a name, holds control', async () => {
    const render = (control: { mine: boolean; name: string | null; handedCaptions: boolean }) =>
      renderScreen(<SpeakerScreen deckId="7Kq2abcdEFGH" />, {
        liveSpeech: {
          session: fakeSpeakerSession({ control }),
          captions: fakeCaptionsController(aCaptionsSnapshot()),
        },
      });

    const held = await render({ mine: false, name: 'Sam Lee', handedCaptions: false });
    expect(screen.getByTestId(talkTestIds.controlBanner)).toBeTruthy();
    held.unmount();

    const nobody = await render({ mine: false, name: null, handedCaptions: false });
    expect(screen.queryByTestId(talkTestIds.controlBanner)).toBeNull();
    nobody.unmount();
  });
});
