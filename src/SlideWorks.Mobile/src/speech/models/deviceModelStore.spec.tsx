import NetInfo from '@react-native-community/netinfo';
import { createDeviceModelStore } from './deviceModelStore';

const SHA = 'f'.repeat(64);

jest.mock('@slideworks/core/liveSpeech/speechModels', () => ({
  getSpeechModels: jest.fn(async () => ({
    models: [
      {
        id: 'vad1',
        purpose: 'vad',
        engine: 'sherpa-onnx',
        modelType: 'silero_vad',
        languages: [],
        bytes: 10,
        licence: null,
        files: [
          {
            role: 'vad',
            name: 'v.onnx',
            url: 'https://example.test/v.onnx',
            bytes: 10,
            sha256: 'f'.repeat(64),
          },
        ],
      },
    ],
  })),
}));

// The shared fs mock has no moveFile or readDir; this spec adds them and keeps what it needs from the shared one.
jest.mock('@dr.pogodin/react-native-fs', () => {
  const hashes = new Map<string, string>();
  const present = new Set<string>();
  const fs = {
    __test: { hashes, present },
    DocumentDirectoryPath: '/documents',
    LibraryDirectoryPath: '/library',
    hash: jest.fn(async (path: string) => hashes.get(path) ?? ''),
    exists: jest.fn(async (path: string) => present.has(path)),
    mkdir: jest.fn(async () => undefined),
    unlink: jest.fn(async (path: string) => void present.delete(path)),
    moveFile: jest.fn(async (from: string, to: string) => {
      present.delete(from);
      present.add(to);
    }),
    readDir: jest.fn(async () => []),
  };
  return { __esModule: true, ...fs, default: fs };
});

const { downloads } = jest.requireMock('expo-file-system').__test;
const rnfs = jest.requireMock('@dr.pogodin/react-native-fs');

async function flush() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

beforeEach(() => {
  rnfs.__test.hashes.clear();
  rnfs.__test.present.clear();
  jest.clearAllMocks();
});

describe('deviceModelStore', () => {
  it('DeviceModelStore_WhenDownloadCompletesWithMatchingHash_ShouldBeReady', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ type: 'wifi', isConnected: true });
    const store = createDeviceModelStore();
    await store.refresh();
    await store.download(['vad1'], { allowMobileData: false });
    await flush();
    expect(downloads).toHaveLength(1);
    downloads[0].progress(4, 10);
    expect(store.statuses()[0].receivedBytes).toBe(4);
    const part = (downloads[0].destination as { uri: string }).uri.replace('file://', '');
    rnfs.__test.hashes.set(part, SHA);
    downloads[0].complete();
    await flush();
    expect(store.statuses()[0].state).toBe('ready');
    expect(store.pathsFor('vad1')?.vad).toMatch(/v\.onnx$/);
  });

  it('DeviceModelStore_WhenWifiDropsBeforeAnyBytes_ShouldRestartTheTransferOnReturn', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ type: 'wifi', isConnected: true });
    const store = createDeviceModelStore();
    await store.refresh();
    await store.download(['vad1'], { allowMobileData: false });
    await flush();
    const emit = (NetInfo.addEventListener as jest.Mock).mock.calls.at(-1)![0];
    emit({ type: 'none', isConnected: false });
    await flush();
    expect(store.statuses()[0].state).toBe('waitingForWifi');
    emit({ type: 'wifi', isConnected: true });
    await flush();
    expect(store.statuses()[0].state).toBe('downloading');
    expect(downloads).toHaveLength(2);
    expect(downloads[1].resumed).toBe(false);
  });

  it('DeviceModelStore_WhenWifiDropsAfterSomeBytes_ShouldResumeTheTransfer', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ type: 'wifi', isConnected: true });
    const store = createDeviceModelStore();
    await store.refresh();
    await store.download(['vad1'], { allowMobileData: false });
    await flush();
    downloads[0].progress(4, 10);
    const emit = (NetInfo.addEventListener as jest.Mock).mock.calls.at(-1)![0];
    emit({ type: 'none', isConnected: false });
    await flush();
    emit({ type: 'wifi', isConnected: true });
    await flush();
    expect(downloads).toHaveLength(2);
    expect(downloads[1].resumed).toBe(true);
  });

  it('DeviceModelStore_WhenCreatingAModelFolderOnIos_ShouldExcludeItFromBackup', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ type: 'wifi', isConnected: true });
    const store = createDeviceModelStore();
    await store.refresh();
    await store.download(['vad1'], { allowMobileData: false });
    await flush();
    expect(rnfs.mkdir).toHaveBeenCalledWith('/library/Application Support/speech-models/vad1', {
      NSURLIsExcludedFromBackupKey: true,
    });
  });

  it('DeviceModelStore_WhenRefreshingOnIos_ShouldExcludeTheRootFromBackupEvenIfItExists', async () => {
    rnfs.__test.present.add('/library/Application Support/speech-models');
    const store = createDeviceModelStore();
    await store.refresh();
    expect(rnfs.mkdir).toHaveBeenCalledWith('/library/Application Support/speech-models', {
      NSURLIsExcludedFromBackupKey: true,
    });
  });
});
