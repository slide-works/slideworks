// The JS contract of the live-speech native module (contract C8). Types only; the skeleton and the native code are
// elsewhere. Jest and Vitest use FakeLiveSpeech (src/test-support), never the native module.
import type { PlaysOn } from '@slideworks/core/liveSpeech/listenChoices';

// PlaysOn is Core's type (C5); it is re-exported here, never redefined.
export type { PlaysOn };

// What the lock screen and the notification show. artworkUri is null in V2: the module shows the app icon.
export type NowPlaying = { title: string; artist: string; artworkUri: string | null };

export type NativeVoice = {
  id: string;
  name: string;
  locale: string;
  quality: 'default' | 'enhanced' | 'premium';
  needsDownload: boolean;
  requiresNetwork: boolean;
};

export type AudioOutput = {
  id: string;
  kind: 'headphones' | 'loudspeaker' | 'earpiece';
  name: string;
};

// Rate is 0.8 to 1.5.
export type SpokenLine = {
  id: string;
  text: string;
  locale: string;
  voiceId: string | null;
  rate: number;
};

// startSession rejects with one of these.
export type StartSessionError = 'not_foreground' | 'session_failed';

export type SetPlaysOnResult = 'ok' | 'unavailable' | 'needsPermission';
export type EarpiecePermission = 'granted' | 'undetermined' | 'denied';

export type LiveSpeechEvents = {
  utteranceStart: { id: string };
  utteranceDone: { id: string };
  utteranceError: { id: string; code: 'voice_unavailable' | 'synthesis_failed' };
  remoteCommand: { command: 'play' | 'pause' | 'jumpToLive' };
  headphonesOut: { output: string; outputsLeft: AudioOutput[] };
  outputsChanged: { outputs: AudioOutput[] };
  interruption: { type: 'began' | 'ended'; shouldResume: boolean };
  sessionEnded: { reason: 'pausedTooLong' | 'ended' };
  voicesChanged: Record<string, never>;
};

// Order: startSession, setPlaysOn, enqueue...; endSession last. Calls before startSession have no effect, except
// getVoices, previewVoice, getOutputs, earpiecePermission, requestEarpiecePermission and showRoutePicker.
export type LiveSpeechNative = {
  // Foreground only.
  startSession(meta: NowPlaying): Promise<void>;
  updateNowPlaying(meta: Partial<NowPlaying>): void;
  enqueue(line: SpokenLine, replaceQueued: boolean): void;
  // Stops the current line, drops the queue, then emits remoteCommand { jumpToLive }.
  jumpToLive(): void;
  pause(): void;
  resume(): void;
  endSession(): Promise<void>;
  getVoices(): Promise<NativeVoice[]>;
  // Outside a session; plays on the current route.
  previewVoice(voiceId: string, locale: string, text: string): Promise<void>;
  // Android opens the voice installer; iOS opens the app's Settings page and resolves false.
  openVoiceInstaller(): Promise<boolean>;
  getOutputs(): Promise<AudioOutput[]>;
  setPlaysOn(choice: PlaysOn): Promise<SetPlaysOnResult>;
  // Android is always 'granted'.
  earpiecePermission(): Promise<EarpiecePermission>;
  // iOS shows the microphone prompt; Android resolves 'granted'.
  requestEarpiecePermission(): Promise<'granted' | 'denied'>;
  // iOS system route picker; Android no-op.
  showRoutePicker(): void;
  addListener<E extends keyof LiveSpeechEvents>(
    event: E,
    listener: (payload: LiveSpeechEvents[E]) => void,
  ): { remove(): void };
};
