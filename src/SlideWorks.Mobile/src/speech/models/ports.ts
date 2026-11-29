import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';

// What the model store needs from the phone, so the store's rules run in Node. The device wiring is deviceModelStore.ts.

export type Network = 'wifi' | 'cellular' | 'none';

export interface Connectivity {
  current(): Promise<Network>;
  subscribe(listener: (network: Network) => void): () => void;
}

// One file being downloaded. `done` rejects when the transfer fails or is cancelled, and stays pending while paused.
export interface Transfer {
  readonly done: Promise<void>;
  pause(): Promise<void>;
  resume(): void;
  cancel(): void;
}

export interface ModelFiles {
  // The folder that holds one folder per model id.
  readonly root: string;
  ensureDirectory(path: string): Promise<void>;
  // The names of the model folders under root.
  listModelFolders(): Promise<string[]>;
  // The file names directly inside a folder.
  listFiles(path: string): Promise<string[]>;
  exists(path: string): Promise<boolean>;
  // SHA-256 as lower-case hex, computed natively.
  sha256(path: string): Promise<string>;
  move(from: string, to: string): Promise<void>;
  // A file or a folder; nothing happens when it isn't there.
  remove(path: string): Promise<void>;
  startTransfer(url: string, path: string, onProgress: (bytesWritten: number) => void): Transfer;
}

export type ModelStoreDeps = {
  fetchManifest(): Promise<SpeechModelView[]>;
  files: ModelFiles;
  connectivity: Connectivity;
};
