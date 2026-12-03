import type { SpeakFailure, Utterance, UtteranceEvents, WebVoice } from './types';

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

export const VOICES_WAIT_MS = 3000;
export const VOICES_POLL_MS = 200;
export const NO_START_MS = 4000;
const END_BASE_MS = 5000;
// A slow voice reads about this many characters a second at rate 1; the end watchdog allows three times as long.
const CHARS_PER_SECOND = 12;

export type SynthHost = Pick<
  SpeechSynthesis,
  'getVoices' | 'speak' | 'cancel' | 'addEventListener' | 'removeEventListener'
>;

const failureOf = (error: string | undefined): SpeakFailure => {
  switch (error) {
    case 'synthesis-failed':
    case 'language-unavailable':
    case 'voice-unavailable':
      return 'noVoice';
    case 'not-allowed':
      return 'notAllowed';
    default:
      return 'other';
  }
};

const webVoiceOf = (voice: SpeechSynthesisVoice): WebVoice => ({
  id: voice.voiceURI,
  name: voice.name,
  lang: voice.lang,
  local: voice.localService,
});

type Playing = { key: number; timer: ReturnType<typeof setTimeout> | null };

// synth and makeUtterance are the browser's; a host without speech synthesis answers no voices and fails every line.
export function createBrowserSpeechEngine(
  synth: SynthHost | undefined = typeof speechSynthesis === 'undefined'
    ? undefined
    : speechSynthesis,
  makeUtterance: (text: string) => SpeechSynthesisUtterance = (text) =>
    new SpeechSynthesisUtterance(text),
): SpeechEngine {
  let playing: Playing | null = null;
  // The browser may drop an utterance that nothing references, so the live ones are held here.
  const held: SpeechSynthesisUtterance[] = [];

  const stopWatchdog = () => {
    if (playing?.timer) clearTimeout(playing.timer);
  };
  const voiceFor = (id: string | null): SpeechSynthesisVoice | null =>
    id === null ? null : (synth?.getVoices().find((v) => v.voiceURI === id) ?? null);

  return {
    voices() {
      if (synth === undefined) return Promise.resolve([]);
      const host = synth;
      return new Promise<WebVoice[]>((resolve) => {
        const read = () => host.getVoices().map(webVoiceOf);
        const finish = (list: WebVoice[]) => {
          clearInterval(poll);
          clearTimeout(limit);
          host.removeEventListener('voiceschanged', check);
          resolve(list);
        };
        const check = () => {
          const list = read();
          if (list.length > 0) finish(list);
        };
        host.addEventListener('voiceschanged', check);
        const poll = setInterval(check, VOICES_POLL_MS);
        const limit = setTimeout(() => finish(read()), VOICES_WAIT_MS);
        check();
      });
    },
    preview(voiceId, lang, text) {
      if (synth === undefined) return;
      synth.cancel();
      const u = makeUtterance(text);
      u.lang = lang;
      u.voice = voiceFor(voiceId);
      held.length = 0;
      held.push(u);
      synth.speak(u);
    },
    unlock() {
      // iOS lets a page speak only after a tap has spoken: an inaudible empty utterance is that first speech.
      if (synth === undefined) return;
      const u = makeUtterance('');
      u.volume = 0;
      synth.speak(u);
    },
    speak(u, on) {
      stopWatchdog();
      if (synth === undefined) {
        on.fail('noVoice');
        return;
      }
      const me: Playing = { key: u.key, timer: null };
      playing = me;
      const current = () => playing === me;
      const fail = (code: SpeakFailure) => {
        if (!current()) return;
        stopWatchdog();
        playing = null;
        synth.cancel();
        on.fail(code);
      };
      const text = makeUtterance(u.text);
      text.lang = u.lang;
      const voice = voiceFor(u.voiceId);
      // A voice that was asked for and is gone must not fall back to the browser's default.
      if (u.voiceId !== null && voice === null) {
        playing = null;
        on.fail('noVoice');
        return;
      }
      text.voice = voice;
      text.rate = u.rate;
      text.onstart = () => {
        if (!current()) return;
        stopWatchdog();
        const estimate = (u.text.length / (CHARS_PER_SECOND * u.rate)) * 1000;
        me.timer = setTimeout(() => fail('other'), 3 * estimate + END_BASE_MS);
        on.start();
      };
      text.onend = () => {
        if (!current()) return;
        stopWatchdog();
        playing = null;
        on.end();
      };
      text.onerror = (event) => fail(failureOf(event.error));
      held.length = 0;
      held.push(text);
      me.timer = setTimeout(() => fail('other'), NO_START_MS);
      synth.speak(text);
    },
    cancel() {
      stopWatchdog();
      playing = null;
      held.length = 0;
      synth?.cancel();
    },
  };
}
