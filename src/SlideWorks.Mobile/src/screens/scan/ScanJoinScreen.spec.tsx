import { useCameraPermissions } from 'expo-camera';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { links } from '../../links';
import { anAudienceState, aJoinSummary } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderApp } from '../../test-support/renderApp';
import { joinCardTestIds } from '../home/joinTestIds';
import { joinTestIds as joinPageTestIds } from '../join/testIds';
import { scanTestIds } from './testIds';

const camera = (
  jest.requireMock('expo-camera') as { __test: { emitScan(data: string, type?: string): void } }
).__test;
const scan = (data: string) =>
  act(async () => {
    camera.emitScan(data);
  });

describe('Scan the code', () => {
  it('ScanJoinScreen_WhenScanPressedOnHome_ShouldOpenTheCamera', async () => {
    await renderApp({ api: fakeApi() });

    await fireEvent.press(screen.getByTestId(joinCardTestIds.scan));

    expect(await screen.findByTestId(scanTestIds.camera)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.scanJoin()));
  });

  it('ScanJoinScreen_WhenJoinLinkScanned_ShouldReplaceItWithTheTalk', async () => {
    fakeHub().respond('JoinAudience', anAudienceState());
    const api = fakeApi({ 'GET /api/join/482913': aJoinSummary() });
    await renderApp({ url: links.scanJoin(), api });
    await screen.findByTestId(scanTestIds.camera);

    await scan('https://slideworks.live/j/482913');

    expect(await screen.findByTestId(joinPageTestIds.root)).toBeOnTheScreen();
    expect(screen).toHavePathname(String(links.join('482913')));
    expect(screen.queryByTestId(scanTestIds.root)).toBeNull();
  });

  it('ScanJoinScreen_WhenOtherQrScanned_ShouldSayNotATalkAndKeepScanning', async () => {
    await renderApp({ url: links.scanJoin(), api: fakeApi() });
    await screen.findByTestId(scanTestIds.camera);

    await scan('https://example.com');

    expect(await screen.findByTestId(scanTestIds.notATalk)).toBeOnTheScreen();
    expect(screen.getByTestId(scanTestIds.camera)).toBeOnTheScreen();
  });

  it('ScanJoinScreen_WhenCameraDenied_ShouldExplainAndAskAgain', async () => {
    const denied = { status: 'denied', granted: false, canAskAgain: true, expires: 'never' };
    const request = jest.fn(async () => denied);
    jest
      .mocked(useCameraPermissions)
      .mockReturnValue([denied as never, request as never, jest.fn() as never]);
    await renderApp({ url: links.scanJoin(), api: fakeApi() });

    expect(await screen.findByTestId(scanTestIds.denied)).toBeOnTheScreen();
    expect(screen.queryByTestId(scanTestIds.camera)).toBeNull();
    await fireEvent.press(screen.getByTestId(scanTestIds.askAgain));
    expect(request).toHaveBeenCalledTimes(1);
  });
});
