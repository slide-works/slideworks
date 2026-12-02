import { router } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { HOSTED_SERVER, links } from '../../links';
import { anAudienceState, aJoinSummary } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderApp } from '../../test-support/renderApp';
import { joinTestIds as joinPageTestIds } from '../join/testIds';
import { scanTestIds } from '../scan/testIds';
import { joinCardTestIds } from './joinTestIds';
import { homeTestIds } from './testIds';

async function type(digits: string) {
  for (const digit of digits) {
    await fireEvent.press(screen.getByTestId(joinCardTestIds.key(Number(digit))));
  }
}

describe('Home join card', () => {
  it('JoinCard_WhenSixthDigitTyped_ShouldOpenTheTalk', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', anAudienceState());
    const api = fakeApi({ 'GET /api/join/482913': aJoinSummary() });
    await renderApp({ api });

    await type('482913');

    expect(await screen.findByTestId(joinPageTestIds.root)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.join('482913')));
    expect(api.callsTo('GET /api/join/482913')[0].origin).toBe(HOSTED_SERVER);
  });

  it('JoinCard_WhenDeletePressedAfterThreeDigits_ShouldShowTwoDigits', async () => {
    await renderApp({ api: fakeApi() });
    await type('482');
    expect(screen.getByTestId(joinCardTestIds.code).props.accessibilityLabel).toBe(
      'Join code, 4 8 2, 3 of 6 digits',
    );

    await fireEvent.press(screen.getByTestId(joinCardTestIds.delete));

    expect(screen.getByTestId(joinCardTestIds.code).props.accessibilityLabel).toBe(
      'Join code, 4 8, 2 of 6 digits',
    );
    expect(screen.getByTestId(joinCardTestIds.box(1))).toHaveTextContent('8');
    expect(screen.getByTestId(joinCardTestIds.box(2))).toHaveTextContent('');
    expect(screen.getByTestId(homeTestIds.root)).toBeOnTheScreen();
  });

  it('JoinCard_WhenScanPressed_ShouldOpenTheScanner', async () => {
    await renderApp({ api: fakeApi() });

    await fireEvent.press(screen.getByTestId(joinCardTestIds.scan));

    expect(await screen.findByTestId(scanTestIds.root)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.scanJoin()));
  });

  it('JoinCard_WhenSignedOut_ShouldAlwaysShowKeypad', async () => {
    await renderApp({ api: fakeApi() });

    expect(screen.getByTestId(joinCardTestIds.key(5))).toBeOnTheScreen();
  });

  it('JoinCard_WhenSixthDigitTappedTwiceInOneFrame_ShouldJoinOnce', async () => {
    fakeHub().respond('JoinAudience', anAudienceState());
    const api = fakeApi({ 'GET /api/join/482913': aJoinSummary() });
    await renderApp({ api });
    await type('48291');

    await act(async () => {
      fireEvent.press(screen.getByTestId(joinCardTestIds.key(3)));
      fireEvent.press(screen.getByTestId(joinCardTestIds.key(3)));
    });

    // One push: a single Back lands on Home again.
    await act(async () => router.back());
    expect(screen).toHavePathname(String(links.home()));
  });
});
