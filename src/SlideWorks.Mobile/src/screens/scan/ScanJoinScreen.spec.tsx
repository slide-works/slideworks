import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { links } from '../../links';
import { anAudienceState, aJoinSummary } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderApp } from '../../test-support/renderApp';
import { joinTestIds as joinPageTestIds } from '../join/testIds';
import { scanTestIds } from './testIds';

const camera = (
  jest.requireMock('expo-camera') as { __test: { emitScan(data: string, type?: string): void } }
).__test;
const scan = (data: string) =>
  act(async () => {
    camera.emitScan(data);
  });

const defaultPermissions = jest.mocked(useCameraPermissions).getMockImplementation();
const denied = { status: 'denied', granted: false, canAskAgain: true, expires: 'never' };
const permissions = (state: object, request: () => Promise<unknown>) =>
  jest
    .mocked(useCameraPermissions)
    .mockReturnValue([state as never, request as never, jest.fn() as never]);

describe('Scan the code', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    if (defaultPermissions)
      jest.mocked(useCameraPermissions).mockImplementation(defaultPermissions);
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
    const request = jest.fn(async () => denied);
    permissions(denied, request);
    await renderApp({ url: links.scanJoin(), api: fakeApi() });

    expect(await screen.findByTestId(scanTestIds.denied)).toBeOnTheScreen();
    expect(screen.queryByTestId(scanTestIds.camera)).toBeNull();
    await fireEvent.press(screen.getByTestId(scanTestIds.askAgain));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('ScanJoinScreen_WhenCameraDeniedForGood_ShouldOpenSettings', async () => {
    const request = jest.fn(async () => denied);
    permissions({ ...denied, canAskAgain: false }, request);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await renderApp({ url: links.scanJoin(), api: fakeApi() });

    await fireEvent.press(await screen.findByTestId(scanTestIds.askAgain));

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('ScanJoinScreen_WhenFirstPermissionRequestRejects_ShouldShowErrorInsteadOfSpinner', async () => {
    const undetermined = { status: 'undetermined', granted: false, canAskAgain: true };
    permissions(undetermined, () => Promise.reject(new Error('native failure')));
    await renderApp({ url: links.scanJoin(), api: fakeApi() });

    expect(await screen.findByTestId(scanTestIds.requestFailed)).toBeOnTheScreen();
    expect(screen.queryByTestId(scanTestIds.loading)).toBeNull();
  });

  it('ScanJoinScreen_WhenSameJoinLinkScannedRepeatedly_ShouldOpenTheTalkOnce', async () => {
    fakeHub().respond('JoinAudience', anAudienceState());
    const api = fakeApi({ 'GET /api/join/482913': aJoinSummary() });
    await renderApp({ url: links.scanJoin(), api });
    await screen.findByTestId(scanTestIds.camera);

    await act(async () => {
      camera.emitScan('https://slideworks.live/j/482913');
      camera.emitScan('https://slideworks.live/j/482913');
    });

    await act(async () => router.back());
    // One replace: Back from the talk leaves the app, so the scanner is not underneath it.
    expect(screen.queryByTestId(scanTestIds.root)).toBeNull();
    expect(api.callsTo('GET /api/join/482913')).toHaveLength(1);
  });
});
