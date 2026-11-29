import { useCameraPermissions } from 'expo-camera';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { links } from '../../links';
import { LAST_SERVER_KEY, SESSION_KEY } from '../../session/sessionStore';
import { aDeviceSessionExchange } from '../../test-support/builders';
import { mockStorage } from '../../test-support/nativeMocks';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi } from '../../test-support/signedInApi';
import { signInTestIds } from '../signIn/testIds';
import { talksTestIds } from '../talks/testIds';
import { pairTestIds } from './testIds';

const SECRET = 'swd_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const ORIGIN = 'https://laptop.example';
const PAIR = 'POST /api/auth/device-sessions/pair';

const camera = (
  jest.requireMock('expo-camera') as {
    __test: { emitScan(data: string, type?: string): void };
  }
).__test;

const scan = (data: string) =>
  act(async () => {
    camera.emitScan(data);
  });

describe('PairScreen', () => {
  it('PairScreen_WhenValidCodeScanned_ShouldSignInAndOpenPresentingNow', async () => {
    const server = signedInApi({
      [PAIR]: { status: 201, body: aDeviceSessionExchange({ secret: SECRET }) },
    });
    await renderApp({ url: links.pair(), api: server });
    await screen.findByTestId(pairTestIds.camera);

    await scan(`${ORIGIN}/app/pair#code=c0de`);

    await waitFor(() => expect(screen.getByTestId(talksTestIds.root)).toBeOnTheScreen());
    const [call] = server.callsTo(PAIR);
    expect(call.origin).toBe(ORIGIN);
    expect(call.body).toMatchObject({ code: 'c0de' });
    expect(JSON.parse(mockStorage.secure.get(SESSION_KEY) ?? '{}')).toEqual({
      origin: ORIGIN,
      secret: SECRET,
    });
    expect(mockStorage.kv.get(LAST_SERVER_KEY)).toBe(ORIGIN);
  });

  it('PairScreen_WhenOtherQrScanned_ShouldSayNotASlideWorksCode', async () => {
    const server = signedInApi();
    await renderApp({ url: links.pair(), api: server });
    await screen.findByTestId(pairTestIds.camera);

    await scan('https://example.com/menu');
    await scan(`${ORIGIN}/app/pair#deck=d1`);

    expect(await screen.findByTestId(pairTestIds.notOurs)).toBeOnTheScreen();
    expect(server.callsTo(PAIR)).toHaveLength(0);
    expect(mockStorage.secure.get(SESSION_KEY)).toBeUndefined();
  });

  it('PairScreen_WhenPairExpired_ShouldShowServerMessage', async () => {
    const message = 'This code has expired or was already used. Show a new one on your laptop.';
    const server = signedInApi({
      [PAIR]: { status: 400, body: { error: 'pair_expired', message } },
    });
    await renderApp({ url: links.pair(), api: server });
    await screen.findByTestId(pairTestIds.camera);

    await scan(`${ORIGIN}/app/pair#code=old`);

    expect(await screen.findByTestId(pairTestIds.refusal)).toHaveTextContent(message);
    expect(mockStorage.secure.get(SESSION_KEY)).toBeUndefined();
    expect(screen.queryByTestId(talksTestIds.root)).toBeNull();
  });

  it.each([false, true])(
    'PairScreen_WhenCameraDeniedCanAskAgain%s_ShouldExplainSettingsAndNotPrompt',
    async (canAskAgain) => {
      const request = jest.fn();
      const denied = { status: 'denied', granted: false, canAskAgain, expires: 'never' };
      jest
        .mocked(useCameraPermissions)
        .mockReturnValue([denied as never, request as never, jest.fn() as never]);
      await renderApp({ url: links.pair(), api: signedInApi() });

      expect(await screen.findByTestId(pairTestIds.cameraDenied)).toHaveTextContent(
        'Allow the camera in Settings to scan the code.',
      );
      expect(screen.queryByTestId(pairTestIds.camera)).toBeNull();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('PairScreen_WhenCameraUndetermined_ShouldRequestOnce', async () => {
    const request = jest.fn();
    const undetermined = {
      status: 'undetermined',
      granted: false,
      canAskAgain: true,
      expires: 'never',
    };
    jest
      .mocked(useCameraPermissions)
      .mockReturnValue([undetermined as never, request as never, jest.fn() as never]);
    await renderApp({ url: links.pair(), api: signedInApi() });
    await screen.findByTestId(pairTestIds.root);

    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(pairTestIds.cameraDenied)).toBeNull();
  });

  it('PairScreen_WhenPermissionRequestPending_ShouldShowLoading', async () => {
    const undetermined = {
      status: 'undetermined',
      granted: false,
      canAskAgain: true,
      expires: 'never',
    };
    const request = jest.fn(() => new Promise(() => {}));
    jest
      .mocked(useCameraPermissions)
      .mockReturnValue([undetermined as never, request as never, jest.fn() as never]);
    await renderApp({ url: links.pair(), api: signedInApi() });

    expect(await screen.findByTestId(pairTestIds.cameraLoading)).toBeOnTheScreen();
    expect(screen.queryByTestId(pairTestIds.cameraDenied)).toBeNull();
  });

  it('PairScreen_WhenPermissionRequestRejects_ShouldShowErrorWithoutUnhandledRejection', async () => {
    const undetermined = {
      status: 'undetermined',
      granted: false,
      canAskAgain: true,
      expires: 'never',
    };
    const request = jest.fn(() => Promise.reject(new Error('native failure')));
    jest
      .mocked(useCameraPermissions)
      .mockReturnValue([undetermined as never, request as never, jest.fn() as never]);
    await renderApp({ url: links.pair(), api: signedInApi() });

    expect(await screen.findByTestId(pairTestIds.cameraError)).toBeOnTheScreen();
    expect(screen.queryByTestId(pairTestIds.cameraLoading)).toBeNull();
  });

  it('opens from the Sign in screen', async () => {
    await renderApp({ url: links.signIn(), api: signedInApi() });
    await fireEvent.press(screen.getByTestId(signInTestIds.scanCode));
    expect(await screen.findByTestId(pairTestIds.root)).toBeOnTheScreen();
  });
});
