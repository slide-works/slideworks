import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { getSpeechModels } from '@slideworks/core/liveSpeech/speechModels';
import { File } from 'expo-file-system';
import * as fs from '@dr.pogodin/react-native-fs';
import { Platform } from 'react-native';
import { createModelStore } from './createModelStore';
import type { Connectivity, ModelFiles, Network, Transfer } from './ports';
import type { ModelStore } from './types';

const fileUri = (path: string) => `file://${path}`;

// iOS: Application Support; Android: the documents folder.
// TODO: exclude the folder from iCloud backup; the frozen native dependencies have no call for it.
const ROOT =
  Platform.OS === 'ios'
    ? `${fs.LibraryDirectoryPath}/Application Support/speech-models`
    : `${fs.DocumentDirectoryPath}/speech-models`;

function toNetwork(state: NetInfoState): Network {
  if (!state.isConnected) return 'none';
  return state.type === 'wifi' || state.type === 'ethernet' ? 'wifi' : 'cellular';
}

const connectivity: Connectivity = {
  current: async () => toNetwork(await NetInfo.fetch()),
  subscribe: (listener) => NetInfo.addEventListener((state) => listener(toNetwork(state))),
};

function startTransfer(
  url: string,
  path: string,
  onProgress: (bytesWritten: number) => void,
): Transfer {
  const task = File.createDownloadTask(url, new File(fileUri(path)), {
    onProgress: ({ bytesWritten }: { bytesWritten: number }) => onProgress(bytesWritten),
  });
  let resumeRequested = false;
  let wake: (() => void) | null = null;
  const done = (async () => {
    let file = await task.downloadAsync();
    // A null result means the task was paused: wait for resume(), then carry on from where it stopped.
    while (file === null) {
      if (!resumeRequested) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      resumeRequested = false;
      file = await task.resumeAsync();
    }
  })();
  return {
    done,
    pause: () => task.pauseAsync(),
    resume: () => {
      resumeRequested = true;
      wake?.();
    },
    cancel: () => task.cancel(),
  };
}

const files: ModelFiles = {
  root: ROOT,
  ensureDirectory: (path) => fs.mkdir(path),
  listModelFolders: async () =>
    (await fs.exists(ROOT)) ? (await fs.readDir(ROOT)).map((item) => item.name) : [],
  exists: (path) => fs.exists(path),
  sha256: (path) => fs.hash(path, 'sha256'),
  move: (from, to) => fs.moveFile(from, to),
  remove: async (path) => {
    if (await fs.exists(path)) await fs.unlink(path);
  },
  startTransfer,
};

export function createDeviceModelStore(): ModelStore {
  return createModelStore({
    fetchManifest: async () => (await getSpeechModels()).models,
    files,
    connectivity,
  });
}
