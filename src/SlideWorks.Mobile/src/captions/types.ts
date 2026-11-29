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
}
