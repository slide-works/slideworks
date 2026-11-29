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
// The root and model folders are excluded from iCloud backup on iOS (see ensureDirectory), as the files can be downloaded again.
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
  const create = () =>
    File.createDownloadTask(url, new File(fileUri(path)), {
      onProgress: ({ bytesWritten }: { bytesWritten: number }) => onProgress(bytesWritten),
    });
  let task = create();
  let pauseWanted = false;
  let cancelled = false;
  let wake: (() => void) | null = null;
  const done = (async () => {
    let file: File | null = await task.downloadAsync();
    // A null result means the task was paused: wait for resume(), then carry on from where it stopped.
    while (file === null) {
      while (pauseWanted && !cancelled) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      if (cancelled) throw new Error('The download was cancelled');
      let resumed: File | null = null;
      try {
        resumed = await task.resumeAsync();
      } catch (error) {
        if (cancelled) throw error;
        // No resume data (paused before any bytes arrived) or a task that can't resume: fall through to a fresh start.
      }
      if (resumed === null && pauseWanted) continue; // paused again while resuming
      if (resumed === null) {
        task = create();
        resumed = await task.downloadAsync();
      }
      file = resumed;
    }
  })();
  return {
    done,
    pause: () => {
      pauseWanted = true;
      return task.pauseAsync();
    },
    resume: () => {
      pauseWanted = false;
      wake?.();
    },
    cancel: () => {
      cancelled = true;
      wake?.();
      task.cancel();
    },
  };
}

const directoryOptions = Platform.OS === 'ios' ? { NSURLIsExcludedFromBackupKey: true } : undefined;

// Creates the root (or marks the existing one) as excluded from backup; run on every initialisation.
const ensureRoot = () => fs.mkdir(ROOT, directoryOptions);

const files: ModelFiles = {
  root: ROOT,
  ensureDirectory: async (path) => {
    await ensureRoot();
    await fs.mkdir(path, directoryOptions);
  },
  listModelFolders: async () => {
    await ensureRoot();
    return (await fs.readDir(ROOT)).map((item) => item.name);
  },
  listFiles: async (path) =>
    (await fs.exists(path)) ? (await fs.readDir(path)).map((item) => item.name) : [],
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
