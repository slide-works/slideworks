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
});
