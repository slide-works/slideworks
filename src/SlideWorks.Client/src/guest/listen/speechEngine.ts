import type { Utterance, UtteranceEvents, WebVoice } from './types';

// The browser's speech synthesis behind one seam (C6). Components and the controller never call speechSynthesis.
export type SpeechEngine = {
  // Resolves within 3000 ms; [] means none. Called again on every sheet open, never cached as "none".
  voices(): Promise<WebVoice[]>;
  // Try: cancels any preview, speaks one line.
  preview(voiceId: string, lang: string, text: string): void;
  // Sync, inside the Start tap, no await before it.
  unlock(): void;
  // One at a time. Sets utterance lang and voice always. Stale events are ignored by key.
  speak(u: Utterance, on: UtteranceEvents): void;
  cancel(): void;
};

// TODO: the real engine: getVoices with voiceschanged and a 200 ms poll, watchdogs and error mapping. This stub reports
// no voices and speaks nothing.
export function createBrowserSpeechEngine(): SpeechEngine {
  return {
    voices: () => Promise.resolve([]),
    preview: () => undefined,
    unlock: () => undefined,
    speak: () => undefined,
    cancel: () => undefined,
  };
}
