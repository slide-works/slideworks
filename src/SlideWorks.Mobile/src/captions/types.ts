import type { MicChoice, MicInput } from '../speech/mics';

export type CaptionsSnapshot = {
  state: 'off' | 'needsSetup' | 'starting' | 'live' | 'paused' | 'offline';
  pausedBy: 'speaker' | 'leftApp' | 'handedOver' | null;
  listening: string[];
  // The last 3 finals.
  heard: { seq: number; lang: string; text: string }[];
  ticker: string | null;
  queued: number;
  keepTranscript: boolean;
  mic: 'unknown' | 'granted' | 'denied';
  // The mic the speaker chose (kept on this phone); null lets the phone pick. A chosen mic that isn't connected when
  // subtitles start is passed over for the phone's pick.
  microphone: MicChoice | null;
  // The mics connected when last listed (listMicrophones, and each start with a chosen mic).
  microphones: MicInput[];
  error: string | null;
};

export interface CaptionsController {
  // A stable reference until something changes.
  snapshot(): CaptionsSnapshot;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  setListening(langs: string[]): void;
  setKeepTranscript(on: boolean): void;
  listMicrophones(): void;
  // Restarts the engine on that mic when subtitles are running.
  setMicrophone(choice: MicChoice | null): void;
}
