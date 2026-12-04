import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppRuntimeContext, createAppRuntime } from '../platform/appRuntime';
import { LiveSpeechProviders } from '../liveSpeech/LiveSpeechProviders';
import { liveSpeechServices, type LiveSpeechOverrides } from './liveSpeech/services';
import { secureStoreModule, kvStoreModule } from './nativeMocks';
import { DEVICE_SIZES, type DeviceName } from './deviceSizes';

// Renders one screen on a 390×844 notched phone (the app is dark only), with its own query cache (retry: false) and an app
// runtime over the in-memory storage. Await it (React Native Testing Library 14's render is async).
export const PHONE_METRICS = DEVICE_SIZES.phone;

// Sizes the window (what useWindowDimensions and Dimensions report) like a device. Dimensions.set tells every mounted
// useWindowDimensions, so a tree re-renders without remounting.
export function setWindowTo(device: DeviceName) {
  const { width, height } = DEVICE_SIZES[device].frame;
  setWindowSize(width, height);
}

// For a size no device has: the boundary cases.
export function setWindowSize(width: number, height: number) {
  const size = { width, height, scale: 2, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
}

export function testQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
}

export async function renderScreen(
  ui: ReactElement,
  { liveSpeech, device = 'phone' }: { liveSpeech?: LiveSpeechOverrides; device?: DeviceName } = {},
) {
  const queryClient = testQueryClient();
  const runtime = createAppRuntime({
    secure: secureStoreModule,
    kv: {
      getItem: kvStoreModule.default.getItemSync,
      setItem: kvStoreModule.default.setItemSync,
      removeItem: (key) => void kvStoreModule.default.removeItemSync(key),
    },
    connectivity: { isOffline: () => false, onOnline: () => () => undefined },
    now: () => Date.now(),
    queryClient,
    goHome: () => undefined,
  });
  const services = liveSpeechServices(liveSpeech);
  const tree = (at: DeviceName) => (
    <SafeAreaProvider initialMetrics={DEVICE_SIZES[at]}>
      <AppRuntimeContext.Provider value={runtime}>
        <QueryClientProvider client={queryClient}>
          <LiveSpeechProviders services={services}>{ui}</LiveSpeechProviders>
        </QueryClientProvider>
      </AppRuntimeContext.Provider>
    </SafeAreaProvider>
  );
  setWindowTo(device);
  const result = await render(tree(device));
  // Folds or unfolds the device under the mounted tree: the window and the safe area change, nothing remounts.
  const rerenderAt = async (at: DeviceName) => {
    await act(async () => {
      setWindowTo(at);
    });
    await result.rerender(tree(at));
  };
  return { ...result, runtime, queryClient, rerenderAt };
}
