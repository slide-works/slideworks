import { renderRouter } from 'expo-router/testing-library';
import { resolve } from 'node:path';
import type { Href } from 'expo-router';
import { links } from '../links';
import { guestKey } from '../guest/guestStore';
import { LAST_EMAIL_KEY, LAST_SERVER_KEY, PENDING_KEY, SESSION_KEY } from '../session/sessionStore';
import type { FakeApi } from './fakeApi';
import { installLiveSpeechServices } from '../liveSpeech/services';
import { liveSpeechServices, type LiveSpeechOverrides } from './liveSpeech/services';
import { mockStorage } from './nativeMocks';
import { useContext } from 'react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEVICE_SIZES, type DeviceName } from './deviceSizes';
import { setWindowTo } from './renderScreen';

// Renders the real app/ routes (root layout, gate and all) at a URL, after seeding the storage the app reads at start:
// the device session (K9) and a guest id (K7). Await it.
export type RenderAppOptions = {
  url?: Href;
  api: FakeApi;
  signedIn?: { origin: string; email: string; secret: string; pending?: boolean } | false;
  guest?: { origin: string; id: string; lastUsedAt?: number };
  liveSpeech?: LiveSpeechOverrides;
  // Sizes the window and the safe area like this device; the default is the phone every spec has always used.
  device?: DeviceName;
};

const appDir = resolve(__dirname, '../../app');

export async function renderApp({
  url = links.home(),
  api,
  signedIn = false,
  guest,
  liveSpeech,
  device = 'phone',
}: RenderAppOptions) {
  setWindowTo(device);
  // The router root has its own safe-area provider with zero insets (in tests), so the device's insets reach
  // useSafeAreaInsets through the mock. The phone keeps what the mock read before: the provider's insets.
  jest.mocked(useSafeAreaInsets).mockImplementation(() => {
    const provided = useContext(SafeAreaInsetsContext);
    return device === 'phone'
      ? (provided ?? DEVICE_SIZES.phone.insets)
      : DEVICE_SIZES[device].insets;
  });
  installLiveSpeechServices(liveSpeechServices(liveSpeech));
  if (signedIn) {
    mockStorage.kv.set(LAST_SERVER_KEY, signedIn.origin);
    mockStorage.kv.set(LAST_EMAIL_KEY, signedIn.email);
    mockStorage.kv.set(PENDING_KEY, String(signedIn.pending ?? false));
    mockStorage.secure.set(
      SESSION_KEY,
      JSON.stringify({ origin: signedIn.origin, secret: signedIn.secret }),
    );
  }
  if (guest) {
    mockStorage.kv.set(
      guestKey(guest.origin),
      JSON.stringify({ id: guest.id, lastUsedAt: guest.lastUsedAt ?? Date.now() }),
    );
  }
  api.install();
  return renderRouter(appDir, { initialUrl: String(url) });
}
