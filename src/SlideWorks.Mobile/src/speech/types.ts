// The on-phone speech seams (L11). 16 kHz mono throughout.
export type Phrase = {
  id: number;
  samples: Float32Array;
  startedAtMs: number;
  endedAtMs: number | null;
};

// Mic + VAD: called with the growing phrase about every 600 ms and once with endedAtMs set.
export interface SpeechInput {
  start(onPhrase: (phrase: Phrase) => void): Promise<void>;
  stop(): Promise<void>;
}

export type Decoded = { text: string; confidence: number; ms: number };

export interface Decoder {
  readonly modelId: string;
  readonly lang: string;
  decode(samples: Float32Array): Promise<Decoded>;
  release(): Promise<void>;
}

export type HeardLine = {
  kind: 'partial' | 'final';
  seq: number;
  lang: string;
  text: string;
  confidence: number;
  heardAtMs: number;
  sttMs: number;
  modelId: string;
};

export interface SpeechEngine {
  start(onLine: (line: HeardLine) => void): Promise<void>;
  stop(): Promise<void>;
}
