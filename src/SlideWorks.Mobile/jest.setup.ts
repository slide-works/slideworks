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
// The live-speech native module (listening, contract C8): the app gets the fake; `fakeLiveSpeech.__test` drives it.
jest.mock('./modules/live-speech/src/LiveSpeechModule', () => ({
  __esModule: true,
  default: require('./src/test-support/listen/FakeLiveSpeech').fakeLiveSpeech,
}));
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
  // The mics getAudioStreamInputs() lists; a test changes it in place (it is reset before each test).
  const inputs = [{ uid: 'builtin-1', name: 'iPhone Microphone', type: 'MicrophoneBuiltIn' }];
  const streams: {
    options: { inputUid?: string };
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
    constructor(options: { inputUid?: string } = {}) {
      streams.push({
        options,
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
      inputs,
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
    AudioModule: { AudioStream, getAudioStreamInputs: jest.fn(() => [...inputs]) },
    useAudioStream: jest.fn(() => ({ stream: new AudioStream(), isStreaming: false })),
    requestRecordingPermissionsAsync: jest.fn(async () => permission),
    getRecordingPermissionsAsync: jest.fn(async () => permission),
    setAudioModeAsync: jest.fn(async () => undefined),
  };
});
jest.mock('expo-file-system', () => {
  // States and results follow expo-file-system's DownloadTask: idle -> active -> completed | error | cancelled, with
  // paused in between; downloadAsync/resumeAsync resolve the File, or null while paused, and reject on error or cancel.
  const downloads: {
    url: string;
    destination: unknown;
    options: unknown;
    resumed: boolean;
    state(): string;
    progress(bytesWritten: number, totalBytes: number): void;
    complete(): void;
    fail(error?: Error): void;
  }[] = [];
  class File {
    uri: string;
    exists = false;
    size = 0;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    delete = jest.fn();
  }
  class Directory extends File {
    create = jest.fn();
  }
  // A fake of expo-file-system's DownloadTask (src/NetworkTasks.ts): the same state guards, errors and lifecycle, with the
  // native task replaced by the entries in `downloads`, which a test drives with progress(), complete() and fail().
  class DownloadTask {
    private _state = 'idle';
    private url: string;
    private destination: unknown;
    private options: { onProgress?: (value: unknown) => void; signal?: AbortSignal } | undefined;
    private listeners: Set<(value: unknown) => void> = new Set();
    private native: { resolve(value: string | null): void; reject(error: Error): void } | null =
      null;
    private resumeData: string | undefined;
    private pauseRequest: Promise<void> | undefined;
    private inFlight: Promise<unknown> | undefined;
    private subscription: { remove(): void } | undefined;
    private abortHandler: (() => void) | undefined;
    private bytesWritten = 0;
    private totalBytes = 0;
    constructor(
      url: string,
      destination: unknown,
      options?: { onProgress?: (value: unknown) => void; signal?: AbortSignal },
    ) {
      this.url = url;
      this.destination = destination;
      this.options = options;
    }
    get state() {
      return this._state;
    }
    private assertState(allowed: string[], method: string) {
      if (!allowed.includes(this._state)) {
        throw new Error(`Cannot call ${method}() in state "${this._state}"`);
      }
    }
    private cleanup() {
      this.subscription?.remove();
      if (this.abortHandler) this.options?.signal?.removeEventListener('abort', this.abortHandler);
      this.subscription = undefined;
      this.abortHandler = undefined;
    }
    private nativeStart(resumed: boolean) {
      const settle = (apply: () => void) => {
        if (this.native) apply();
        this.native = null;
      };
      downloads.push({
        url: this.url,
        destination: this.destination,
        options: this.options,
        resumed,
        state: () => this._state,
        progress: (bytesWritten, totalBytes) => {
          this.bytesWritten = bytesWritten;
          this.totalBytes = totalBytes;
          this.listeners.forEach((listener) => listener({ bytesWritten, totalBytes }));
        },
        complete: () => {
          const file =
            this.destination instanceof Directory
              ? new File(this.destination, this.url.split('/').pop() ?? 'download')
              : (this.destination as File);
          file.exists = true;
          file.size = this.totalBytes;
          settle(() => this.native?.resolve(file.uri));
        },
        fail: (error = new Error('download failed')) => settle(() => this.native?.reject(error)),
      });
      return new Promise<string | null>((resolve, reject) => {
        this.native = { resolve, reject };
      });
    }
    private async run(start: () => Promise<string | null>) {
      const abortError = () => {
        const error = new Error('The operation was aborted.');
        error.name = 'AbortError';
        return error;
      };
      try {
        const signal = this.options?.signal;
        if (signal?.aborted) throw abortError();
        if (signal) {
          this.abortHandler = () => this.cancel();
          signal.addEventListener('abort', this.abortHandler, { once: true });
        }
        const onProgress = this.options?.onProgress;
        if (onProgress) this.subscription = this.addListener('progress', onProgress);
        const result = await start();
        if (result) {
          this._state = 'completed';
          this.resumeData = undefined;
          const file = new File(result);
          // The real task emits a final progress event so 100% is always reported.
          if (onProgress && this.totalBytes > 0) {
            onProgress({ bytesWritten: this.totalBytes, totalBytes: this.totalBytes });
          }
          return file;
        }
        await this.pauseRequest;
        this._state = 'paused';
        return null;
      } catch (error) {
        if (this.options?.signal?.aborted) {
          this._state = 'cancelled';
          throw abortError();
        }
        if (this._state === 'cancelled') throw error;
        this._state = 'error';
        throw error;
      } finally {
        this.cleanup();
        this.inFlight = undefined;
      }
    }
    downloadAsync = jest.fn(async () => {
      this.assertState(['idle'], 'downloadAsync');
      this._state = 'active';
      this.pauseRequest = undefined;
      const operation = this.run(() => this.nativeStart(false));
      this.inFlight = operation;
      return operation;
    });
    resumeAsync = jest.fn(async () => {
      this.assertState(['paused'], 'resumeAsync');
      if (!this.resumeData) {
        throw new Error(
          'No resume data available. Was the download paused before any data was received?',
        );
      }
      this._state = 'active';
      this.pauseRequest = undefined;
      const operation = this.run(() => this.nativeStart(true));
      this.inFlight = operation;
      return operation;
    });
    // Takes effect when the pending downloadAsync()/resumeAsync() promise settles with null, as in the real task.
    pause = jest.fn(() => {
      this.assertState(['active'], 'pause');
      this.pauseRequest = Promise.resolve().then(() => {
        this.resumeData = this.bytesWritten > 0 ? `resume:${this.bytesWritten}` : undefined;
        this.native?.resolve(null);
        this.native = null;
      });
    });
    pauseAsync = jest.fn(async () => {
      this.pause();
      await this.pauseRequest;
      await this.inFlight;
    });
    cancel = jest.fn(() => {
      if (['completed', 'cancelled', 'error'].includes(this._state)) return;
      this._state = 'cancelled';
      this.pauseRequest = undefined;
      this.native?.reject(new Error('The download was cancelled'));
      this.native = null;
      this.cleanup();
    });
    addListener = jest.fn((_name: 'progress', listener: (value: unknown) => void) => {
      this.listeners.add(listener);
      return { remove: () => this.listeners.delete(listener) };
    });
    release = jest.fn();
    acknowledgeBackgroundCompletionAsync = jest.fn(async () => undefined);
  }
  return {
    __test: { downloads },
    File: Object.assign(File, {
      createDownloadTask: (url: string, destination: unknown, options?: unknown) =>
        new DownloadTask(url, destination, options as never),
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
type MockCall = { method: 'injectJavaScript' | 'postMessage'; payload: string };
type MockMessageHandler = (event: { nativeEvent: { data: string; url?: string } }) => void;
type MockInstance = {
  index: number;
  testID?: string;
  onMessage: MockMessageHandler | null;
  source?: { uri?: string };
  props: Record<string, unknown>;
  shouldStart: ((event: { url: string }) => boolean) | null;
  calls: MockCall[];
};
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  // Every call from every WebView, in order.
  const calls: MockCall[] = [];
  // The WebViews that are mounted now, in mount order. An instance is added on mount and removed on unmount.
  const instances: MockInstance[] = [];
  let mounted = 0;
  // A WebView is targeted by its testID (a string), or, when it has none, by its mount index (a number: 0 for the first
  // WebView mounted in the test). With no target the most recently mounted WebView is used.
  const find = (target?: string | number): MockInstance => {
    const instance =
      target === undefined
        ? instances[instances.length - 1]
        : instances.find((i) =>
            typeof target === 'string' ? i.testID === target : i.index === target,
          );
    if (!instance) throw new Error(`No mounted WebView matches ${String(target ?? '(any)')}`);
    return instance;
  };
  const WebView = React.forwardRef(function WebView(
    props: {
      testID?: string;
      source?: { uri?: string };
      onMessage?: MockMessageHandler;
      onShouldStartLoadWithRequest?: (event: { url: string }) => boolean;
    },
    ref: unknown,
  ) {
    const instance = React.useRef(null as MockInstance | null);
    if (!instance.current)
      instance.current = {
        index: mounted++,
        testID: props.testID,
        onMessage: null,
        props: {},
        shouldStart: null,
        calls: [],
      };
    instance.current.testID = props.testID;
    instance.current.onMessage = props.onMessage ?? null;
    instance.current.source = props.source;
    instance.current.props = props as Record<string, unknown>;
    instance.current.shouldStart = props.onShouldStartLoadWithRequest ?? null;
    React.useEffect(() => {
      const mine = instance.current as MockInstance;
      instances.push(mine);
      return () => {
        const at = instances.indexOf(mine);
        if (at >= 0) instances.splice(at, 1);
      };
    }, []);
    React.useImperativeHandle(ref, () => {
      const record = (method: MockCall['method']) => (payload: string) => {
        const call = { method, payload };
        calls.push(call);
        (instance.current as MockInstance).calls.push(call);
      };
      return { injectJavaScript: record('injectJavaScript'), postMessage: record('postMessage') };
    });
    return React.createElement(View, { testID: props.testID });
  });
  return {
    __esModule: true,
    default: WebView,
    WebView,
    __test: {
      calls,
      // The calls made to one WebView (see find() for how it is targeted).
      callsFor: (target?: string | number) => find(target).calls,
      // The props the app gave one mounted WebView, as of its last render.
      propsOf: (target?: string | number) => find(target).props,
      // Emit a message from the page to one mounted WebView's onMessage handler. `url` is the page that sent it (the
      // event's nativeEvent.url); it defaults to the WebView's current source, as on a device.
      emitMessage: (data: string, target?: string | number, url?: string) => {
        const instance = find(target);
        instance.onMessage?.({ nativeEvent: { data, url: url ?? instance.source?.uri } });
      },
      // Ask one mounted WebView's onShouldStartLoadWithRequest whether a navigation may start (true with no handler).
      requestNavigation: (url: string, target?: string | number) =>
        find(target).shouldStart?.({ url }) ?? true,
      reset: () => {
        calls.length = 0;
        instances.length = 0;
        mounted = 0;
      },
    },
  };
});
jest.mock('expo-keep-awake', () => ({
  useKeepAwake: jest.fn(),
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));

beforeEach(() => {
  mockStorage.reset();
  require('./src/test-support/listen/FakeLiveSpeech').fakeLiveSpeech.__test.reset();
  resetFakeHub();
  require('react-native-webview').__test.reset();
  require('expo-audio').__test.streams.length = 0;
  require('expo-audio').__test.inputs.splice(0, Infinity, {
    uid: 'builtin-1',
    name: 'iPhone Microphone',
    type: 'MicrophoneBuiltIn',
  });
  require('expo-file-system').__test.downloads.length = 0;
  require('@dr.pogodin/react-native-fs').__test.hashes.clear();
});

afterEach(() => {
  restoreFetch();
});
