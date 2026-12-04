import { act, fireEvent, screen } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import { redirectSystemPath } from '../../../app/+native-intent';
import { HOSTED_SERVER, links } from '../../links';
import { anAudienceState, aJoinSummary } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderApp } from '../../test-support/renderApp';
import { joinCardTestIds } from '../home/joinTestIds';
import { joinTestIds } from '../join/testIds';
import { guestScreenTestIds } from './testIds';

// The audience's happy path through the whole app: a guest joins a live talk by typing its code or scanning its QR code,
// and once the guest page has loaded it is all they see, filling the screen (the page itself lays out the slide, the
// language chip, the subtitles and Listen for the screen's size; GuestFold.spec.tsx in the client checks those).
const code = '482913';
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });

type PageHooks = {
  propsOf(target: string): { source: { uri: string }; style: object; onLoadEnd(): void };
};
const webview = (jest.requireMock('react-native-webview') as { __test: PageHooks }).__test;
const page = () => webview.propsOf(guestScreenTestIds.pageHost);

function liveTalk() {
  fakeHub().respond('JoinAudience', live);
  return fakeApi({
    [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }),
  });
}

async function expectTheTalkFullScreen() {
  expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
  expect(page().source.uri).toBe(`${HOSTED_SERVER}/${code}`);
  await act(async () => page().onLoadEnd());

  // The native stand-in (title, "Slide 3 of 12") gives way to the page, which covers the whole screen.
  expect(screen.queryByTestId(joinTestIds.title)).toBeNull();
  expect(screen.queryByTestId(joinTestIds.slide)).toBeNull();
  expect(StyleSheet.flatten(page().style)).toMatchObject({
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  });
}

describe('Joining a live talk', () => {
  it('GuestPage_WhenJoinedByTypingTheCode_ShouldShowTheTalkFullScreen', async () => {
    const api = liveTalk();
    await renderApp({ api });

    for (const digit of code) {
      await fireEvent.press(screen.getByTestId(joinCardTestIds.key(Number(digit))));
    }

    await expectTheTalkFullScreen();
  });

  it('GuestPage_WhenJoinedByScanningTheQrCode_ShouldShowTheTalkFullScreen', async () => {
    const api = liveTalk();
    const url = redirectSystemPath({ path: `https://slideworks.live/${code}`, initial: true });
    await renderApp({ url: url ?? links.home(), api });

    await expectTheTalkFullScreen();
  });
});
