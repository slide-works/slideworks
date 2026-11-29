import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';

export type ModelState = 'missing' | 'downloading' | 'waitingForWifi' | 'ready' | 'failed';

export type ModelStatus = {
  id: string;
  purpose: 'stt' | 'vad';
  lang: string | null;
  state: ModelState;
  bytes: number;
  receivedBytes: number;
  error: string | null;
};

// Role (encoder, decoder, joiner, tokens, vad) to the file's path on this phone.
export type ModelPaths = Record<string, string>;

export interface ModelStore {
  refresh(): Promise<void>;
  // A stable reference until something changes (for useSyncExternalStore).
  statuses(): ModelStatus[];
  subscribe(listener: () => void): () => void;
  download(ids: string[], options: { allowMobileData: boolean }): Promise<void>;
  cancel(id: string): Promise<void>;
  pathsFor(id: string): ModelPaths | null;
  // Not in L11's original signature, but needed: decoder creation needs each model's metadata (engine, type, languages,
  // files), which ModelStatus doesn't carry. The server's manifest of active models, as last refreshed.
  manifest(): SpeechModelView[];
}
