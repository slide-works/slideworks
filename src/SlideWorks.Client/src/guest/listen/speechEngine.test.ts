import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBrowserSpeechEngine, type SynthHost } from './speechEngine';
import type { SpeakFailure } from './types';

type FakeUtterance = {
  text: string;
  lang: string;
  voice: unknown;
  rate: number;
  volume: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function setup(initialVoices: { voiceURI: string; name: string; lang: string }[] = []) {
  const target = new EventTarget();
  const spoken: FakeUtterance[] = [];
  const state = { voices: initialVoices, cancels: 0 };
  const synth = {
    getVoices: () => state.voices.map((v) => ({ ...v, localService: true })),
    speak: (u: FakeUtterance) => void spoken.push(u),
    cancel: () => void (state.cancels += 1),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  } as unknown as SynthHost;
  const engine = createBrowserSpeechEngine(synth, (text) => {
    const u: FakeUtterance = {
      text,
      lang: '',
      voice: undefined,
      rate: 1,
      volume: 1,
      onstart: null,
      onend: null,
      onerror: null,
    };
    return u as unknown as SpeechSynthesisUtterance;
  });
  return { engine, spoken, state, target };
}

const events = () => {
  const log: string[] = [];
  return {
    log,
    on: {
      start: () => void log.push('start'),
      end: () => void log.push('end'),
      fail: (code: SpeakFailure) => void log.push(`fail:${code}`),
    },
  };
};

describe('speechEngine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('speechEngine_WhenVoicesArriveLate_ShouldResolveAfterVoicesChanged', async () => {
    const { engine, state, target } = setup();
    const result = engine.voices();
    let resolved = false;
    void result.then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(resolved).toBe(false);
    state.voices = [{ voiceURI: 'v1', name: 'Kanya', lang: 'th-TH' }];
    target.dispatchEvent(new Event('voiceschanged'));
    expect(await result).toEqual([{ id: 'v1', name: 'Kanya', lang: 'th-TH', local: true }]);
  });

  it('speechEngine_WhenVoicesArriveWithoutAnEvent_ShouldResolveOnThePoll', async () => {
    const { engine, state } = setup();
    const result = engine.voices();
    state.voices = [{ voiceURI: 'v1', name: 'Kanya', lang: 'th-TH' }];
    await vi.advanceTimersByTimeAsync(200);
    expect(await result).toHaveLength(1);
  });

  it('speechEngine_WhenNoVoicesIn3s_ShouldResolveEmpty', async () => {
    const { engine } = setup();
    const result = engine.voices();
    await vi.advanceTimersByTimeAsync(2999);
    let resolved = false;
    void result.then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual([]);
  });

  it('speechEngine_WhenPreviewTwice_ShouldCancelTheFirst', () => {
    const { engine, spoken, state } = setup([{ voiceURI: 'v1', name: 'Kanya', lang: 'th-TH' }]);
    engine.preview('v1', 'th-TH', 'one');
    engine.preview('v1', 'th-TH', 'two');
    expect(state.cancels).toBe(2);
    expect(spoken.map((u) => u.text)).toEqual(['one', 'two']);
    expect(spoken[1]!.lang).toBe('th-TH');
  });

  it('speechEngine_WhenSpeaking_ShouldSetLangVoiceAndRate', () => {
    const { engine, spoken } = setup([{ voiceURI: 'v1', name: 'Kanya', lang: 'th-TH' }]);
    engine.speak({ key: 1, text: 'hello', lang: 'th-TH', voiceId: 'v1', rate: 1.25 }, events().on);
    expect(spoken[0]).toMatchObject({ text: 'hello', lang: 'th-TH', rate: 1.25 });
    expect((spoken[0]!.voice as { voiceURI: string }).voiceURI).toBe('v1');
  });

  it('speechEngine_WhenNoStartIn4s_ShouldFailOther', () => {
    const { engine } = setup();
    const { log, on } = events();
    engine.speak({ key: 1, text: 'hello', lang: 'en', voiceId: null, rate: 1 }, on);
    vi.advanceTimersByTime(3999);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(['fail:other']);
  });

  it('speechEngine_WhenNoEndInTime_ShouldFailOther', () => {
    const { engine, spoken } = setup();
    const { log, on } = events();
    engine.speak({ key: 1, text: 'hello', lang: 'en', voiceId: null, rate: 1 }, on);
    spoken[0]!.onstart!();
    vi.advanceTimersByTime(4999);
    expect(log).toEqual(['start']);
    vi.advanceTimersByTime(30000);
    expect(log).toEqual(['start', 'fail:other']);
  });

  it.each([
    ['synthesis-failed', 'noVoice'],
    ['language-unavailable', 'noVoice'],
    ['voice-unavailable', 'noVoice'],
    ['not-allowed', 'notAllowed'],
    ['network', 'other'],
  ])('speechEngine_WhenBrowserErrors_ShouldMap_%s', (error, code) => {
    const { engine, spoken } = setup();
    const { log, on } = events();
    engine.speak({ key: 1, text: 'hello', lang: 'en', voiceId: null, rate: 1 }, on);
    spoken[0]!.onerror!({ error });
    expect(log).toEqual([`fail:${code}`]);
  });

  it('speechEngine_WhenEventsAreStale_ShouldIgnoreThem', () => {
    const { engine, spoken } = setup();
    const first = events();
    const second = events();
    engine.speak({ key: 1, text: 'a', lang: 'en', voiceId: null, rate: 1 }, first.on);
    engine.speak({ key: 2, text: 'b', lang: 'en', voiceId: null, rate: 1 }, second.on);
    spoken[0]!.onstart!();
    spoken[0]!.onend!();
    spoken[0]!.onerror!({ error: 'interrupted' });
    expect(first.log).toEqual([]);
    spoken[1]!.onend!();
    expect(second.log).toEqual(['end']);
  });

  it('speechEngine_WhenCancelled_ShouldIgnoreLaterEventsAndWatchdogs', () => {
    const { engine, spoken } = setup();
    const { log, on } = events();
    engine.speak({ key: 1, text: 'a', lang: 'en', voiceId: null, rate: 1 }, on);
    engine.cancel();
    spoken[0]!.onerror!({ error: 'canceled' });
    vi.advanceTimersByTime(60000);
    expect(log).toEqual([]);
  });

  it('speechEngine_WhenUnlocked_ShouldSpeakAnInaudibleUtterance', () => {
    const { engine, spoken } = setup();
    engine.unlock();
    expect(spoken).toHaveLength(1);
    expect(spoken[0]).toMatchObject({ text: '', volume: 0 });
  });

  it('speechEngine_WhenRequestedVoiceIsGone_ShouldFailNoVoiceAndNotSpeak', () => {
    const { engine, spoken } = setup([{ voiceURI: 'th1', name: 'Kanya', lang: 'th-TH' }]);
    const e = events();
    engine.speak({ key: 1, text: 'hi', lang: 'th-TH', voiceId: 'gone', rate: 1 }, e.on);
    expect(spoken).toHaveLength(0);
    expect(e.log).toEqual(['fail:noVoice']);
  });
});
