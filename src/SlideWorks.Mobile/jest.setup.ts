/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories are hoisted above the imports, so they load modules with require(). */
// Jest setup for screen specs (contract K10): every native module the app uses gets a fake here, so specs run without a
// device. Storage is in memory and reset before each test; renderApp seeds it.
import { mockStorage } from './src/test-support/nativeMocks';
import { restoreFetch } from './src/test-support/fakeApi';
import { resetFakeHub } from './src/test-support/fakeHub';

jest.mock('expo-secure-store', () => require('./src/test-support/nativeMocks').secureStoreModule);
jest.mock('expo-sqlite/kv-store', () => require('./src/test-support/nativeMocks').kvStoreModule);
jest.mock('expo-web-browser', () => require('./src/test-support/nativeMocks').webBrowserModule);
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(() => 'light'),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { name: 'SlideWorks', slug: 'slideworks', scheme: 'slideworks', version: '0.0.0' },
  },
}));
jest.mock('expo-application', () => {
  const { APP_BUILD, APP_VERSION } = require('./src/test-support/nativeMocks');
  return {
    nativeApplicationVersion: APP_VERSION,
    nativeBuildVersion: APP_BUILD,
    applicationId: 'app.slideworks.mobile',
    applicationName: 'SlideWorks',
  };
});
jest.mock('expo-device', () => {
  const { DEVICE_NAME } = require('./src/test-support/nativeMocks');
  return { deviceName: DEVICE_NAME, modelName: 'Pixel 9', osName: 'Android', isDevice: false };
});
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: (component: unknown) => component,
  captureException: jest.fn(),
  ErrorBoundary: ({ children }: { children: unknown }) => children,
}));
// Screens build hubs through createHubConnection; fakeHub() decides what the next one does.
jest.mock('@slideworks/core/realtime/hub', () => ({
  ...jest.requireActual('@slideworks/core/realtime/hub'),
  createHubConnection: (...args: unknown[]) =>
    require('./src/test-support/fakeHub').fakeHubFactory(...args),
}));

// Speech, camera and WebView modules (live subtitles). Each fake keeps the smallest surface the seams use and exposes a
// `__test` hook; a spec that needs more overrides the module with its own jest.mock call.
jest.mock('react-native-sherpa-onnx/stt', () => {
  const state = { text: '', lang: 'en', created: [] as string[] };
  return {
    __test: state,
    createSTT: jest.fn(async () => {
      const instanceId = `stt-${state.created.length + 1}`;
      state.created.push(instanceId);
      return {
        instanceId,
        transcribeSamples: jest.fn(async () => ({
          text: state.text,
          tokens: [],
          timestamps: [],
          lang: state.lang,
          emotion: '',
          event: '',
          durations: [],
        })),
        destroy: jest.fn(async () => undefined),
      };
    }),
  };
});
jest.mock('expo-audio', () => {
  const permission = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' };
  const streams: {
    emit(buffer: {
      data: ArrayBuffer;
      sampleRate: number;
      channels: number;
      timestamp: number;
    }): void;
  }[] = [];
  class AudioStream {
    id = `stream-${streams.length + 1}`;
    isStreaming = false;
    private listeners = new Map<string, Set<(payload: never) => void>>();
    constructor() {
      streams.push({
        emit: (buffer) =>
          this.listeners.get('audioStreamBuffer')?.forEach((l) => l(buffer as never)),
      });
    }
    start = jest.fn(async () => {
      this.isStreaming = true;
    });
    stop = jest.fn(() => {
      this.isStreaming = false;
    });
    addListener(name: string, listener: (payload: never) => void) {
      const set = this.listeners.get(name) ?? new Set();
      set.add(listener);
      this.listeners.set(name, set);
      return { remove: () => set.delete(listener) };
    }
    release = jest.fn();
  }
  return {
    __test: {
      streams,
      permission,
      // Emit 16-bit mono PCM to every stream created so far.
      emitPcm: (samples: number[], sampleRate = 16000) =>
        streams.forEach((stream) =>
          stream.emit({
            data: Int16Array.from(samples).buffer,
            sampleRate,
            channels: 1,
            timestamp: 0,
          }),
        ),
    },
    AudioModule: { AudioStream },
    useAudioStream: jest.fn(() => ({ stream: new AudioStream(), isStreaming: false })),
    requestRecordingPermissionsAsync: jest.fn(async () => permission),
    getRecordingPermissionsAsync: jest.fn(async () => permission),
    setAudioModeAsync: jest.fn(async () => undefined),
  };
});
jest.mock('expo-file-system', () => {
  const downloads: { url: string; destination: unknown; resolve(): void }[] = [];
  class File {
    readonly uri: string;
    exists = false;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    delete = jest.fn();
  }
  class Directory extends File {
    create = jest.fn();
  }
  class DownloadTask {
    state = 'idle';
    url: string;
    destination: unknown;
    constructor(url: string, destination: unknown) {
      this.url = url;
      this.destination = destination;
    }
    downloadAsync = jest.fn(
      () =>
        new Promise<unknown>((resolve) => {
          downloads.push({
            url: this.url,
            destination: this.destination,
            resolve: () => resolve(this.destination),
          });
        }),
    );
    addListener = jest.fn(() => ({ remove: jest.fn() }));
    cancel = jest.fn();
    release = jest.fn();
  }
  return {
    __test: { downloads },
    File: Object.assign(File, {
      createDownloadTask: (url: string, destination: unknown) => new DownloadTask(url, destination),
    }),
    Directory,
    DownloadTask,
    Paths: { document: new Directory('file:///documents'), cache: new Directory('file:///cache') },
  };
});
jest.mock('@dr.pogodin/react-native-fs', () => {
  const hashes = new Map<string, string>();
  const fs = {
    __test: { hashes },
    DocumentDirectoryPath: '/documents',
    CachesDirectoryPath: '/cache',
    hash: jest.fn(async (path: string) => hashes.get(path) ?? ''),
    exists: jest.fn(async () => true),
    mkdir: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
  };
  return { __esModule: true, ...fs, default: fs };
});
jest.mock('expo-camera', () => {
  const React = require('react');
  const { View } = require('react-native');
  let onScan: ((result: { type: string; data: string }) => void) | null = null;
  const permission = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' };
  return {
    // Emit a scan to the mounted CameraView, as the barcode scanner would.
    __test: { emitScan: (data: string, type = 'qr') => onScan?.({ type, data }) },
    CameraView: (props: { onBarcodeScanned?: typeof onScan; testID?: string }) => {
      onScan = props.onBarcodeScanned ?? null;
      return React.createElement(View, { testID: props.testID });
    },
    useCameraPermissions: jest.fn(() => [permission, jest.fn(async () => permission)]),
  };
});
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const calls: { method: 'injectJavaScript' | 'postMessage'; payload: string }[] = [];
  const WebView = React.forwardRef(function WebView(props: { testID?: string }, ref: unknown) {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (payload: string) => calls.push({ method: 'injectJavaScript', payload }),
      postMessage: (payload: string) => calls.push({ method: 'postMessage', payload }),
    }));
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: WebView, WebView, __test: { calls } };
});
jest.mock('expo-keep-awake', () => ({
  useKeepAwake: jest.fn(),
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));

beforeEach(() => {
  mockStorage.reset();
  resetFakeHub();
  require('react-native-webview').__test.calls.length = 0;
  require('expo-audio').__test.streams.length = 0;
  require('expo-file-system').__test.downloads.length = 0;
  require('@dr.pogodin/react-native-fs').__test.hashes.clear();
});

afterEach(() => {
  restoreFetch();
});
