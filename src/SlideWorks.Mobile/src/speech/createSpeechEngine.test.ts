import { describe, expect, it, vi } from 'vitest';
import { createSpeechEngine } from './createSpeechEngine';
import type { Decoded, Decoder, HeardLine, Phrase, SpeechInput } from './types';

function fakeInput() {
  let emit: (phrase: Phrase) => void = () => undefined;
  const input = {
    started: 0,
    stopped: 0,
    start(onPhrase: (phrase: Phrase) => void) {
      input.started += 1;
      emit = onPhrase;
      return Promise.resolve();
    },
    stop() {
      input.stopped += 1;
      return Promise.resolve();
    },
    emit(phrase: Phrase) {
      emit(phrase);
    },
  };
  return input satisfies SpeechInput & { emit(phrase: Phrase): void };
}

type Pending = {
  samples: Float32Array;
  resolve(decoded: Decoded): void;
  reject(error: Error): void;
};

// A decoder whose decodes stay pending until the test resolves them.
function fakeDecoder(lang: string) {
  const pending: Pending[] = [];
  const decoder = {
    modelId: `model-${lang}`,
    lang,
    pending,
    released: 0,
    decode(samples: Float32Array) {
      return new Promise<Decoded>((resolve, reject) => {
        pending.push({ samples, resolve, reject });
      });
    },
    release() {
      decoder.released += 1;
      return Promise.resolve();
    },
  };
  return decoder satisfies Decoder;
}

const samples = new Float32Array(4);
const growing = (id: number): Phrase => ({ id, samples, startedAtMs: 100, endedAtMs: null });
const ended = (id: number, endedAtMs: number): Phrase => ({
  id,
  samples,
  startedAtMs: 100,
  endedAtMs,
});
const said = (text: string, confidence: number, ms = 30): Decoded => ({ text, confidence, ms });
// Drains the microtask queue with no timers: every promise chain in the engine is a few hops deep.
const flush = async () => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
};

function setup(langs = ['en', 'th']) {
  const input = fakeInput();
  const decoders = langs.map(fakeDecoder);
  const lines: HeardLine[] = [];
  const engine = createSpeechEngine({ input, decoders, now: () => 5000 });
  return { input, decoders, lines, engine, start: () => engine.start((l) => lines.push(l)) };
}

describe('createSpeechEngine', () => {
  it('createSpeechEngine_WhenThaiSurer_ShouldEmitThaiFinal', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(ended(1, 900));
    decoders[0].pending[0].resolve(said('hello', 0.4, 20));
    decoders[1].pending[0].resolve(said('สวัสดี', 0.9, 45));
    await flush();
    expect(lines).toEqual([
      {
        kind: 'final',
        seq: 1,
        lang: 'th',
        text: 'สวัสดี',
        confidence: 0.9,
        heardAtMs: 900,
        sttMs: 45,
        modelId: 'model-th',
      },
    ]);
  });

  it('createSpeechEngine_WhenPhraseGrows_ShouldDecodePartialsWithLastLanguageOnly', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(growing(1));
    expect(decoders[0].pending).toHaveLength(1);
    expect(decoders[1].pending).toHaveLength(0);
    decoders[0].pending[0].resolve(said('hel', 0.5));
    await flush();
    expect(lines).toMatchObject([{ kind: 'partial', seq: 1, lang: 'en', text: 'hel' }]);

    // A Thai final moves the partials to Thai; the next partial carries the next seq.
    input.emit(ended(1, 900));
    decoders[0].pending[1].resolve(said('x', 0.1));
    decoders[1].pending[0].resolve(said('สวัสดี', 0.9));
    await flush();
    input.emit(growing(2));
    expect(decoders[0].pending).toHaveLength(2);
    expect(decoders[1].pending).toHaveLength(2);
    decoders[1].pending[1].resolve(said('ครับ', 0.8));
    await flush();
    expect(lines.at(-1)).toMatchObject({ kind: 'partial', seq: 2, lang: 'th' });
  });

  it('createSpeechEngine_WhenConfidenceTies_ShouldKeepLastLanguage', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    // First final: English is the starting language, so a tie goes to English.
    input.emit(ended(1, 100));
    decoders[0].pending[0].resolve(said('one', 0.7));
    decoders[1].pending[0].resolve(said('หนึ่ง', 0.7));
    await flush();
    // A Thai win moves the last language; the next tie goes to Thai.
    input.emit(ended(2, 200));
    decoders[0].pending[1].resolve(said('two', 0.2));
    decoders[1].pending[1].resolve(said('สอง', 0.9));
    await flush();
    input.emit(ended(3, 300));
    decoders[0].pending[2].resolve(said('three', 0.6));
    decoders[1].pending[2].resolve(said('สาม', 0.6));
    await flush();
    expect(lines.map((l) => l.lang)).toEqual(['en', 'th', 'th']);
  });

  it('createSpeechEngine_WhenTextEmpty_ShouldEmitNothing', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(growing(1));
    decoders[0].pending[0].resolve(said('  ', 0.9));
    input.emit(ended(1, 100));
    decoders[0].pending[1].resolve(said('', 0.9));
    decoders[1].pending[0].resolve(said(' ', 0.8));
    await flush();
    expect(lines).toEqual([]);

    // Nothing was emitted, so the next final is still seq 1 and an empty text never wins on confidence.
    input.emit(ended(2, 200));
    decoders[0].pending[2].resolve(said('', 0.99));
    decoders[1].pending[1].resolve(said('สอง', 0.3));
    await flush();
    expect(lines).toMatchObject([{ kind: 'final', seq: 1, lang: 'th' }]);
  });

  it('createSpeechEngine_WhenStopped_ShouldStopInputAndReleaseDecoders', async () => {
    const { input, decoders, engine, start } = setup();
    await start();
    await engine.stop();
    expect(input.stopped).toBe(1);
    expect(decoders.map((d) => d.released)).toEqual([1, 1]);
  });

  it('createSpeechEngine_WhenPhraseEndsDuringPartialDecode_ShouldDropThePartialAndEmitTheFinal', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(growing(1));
    input.emit(ended(1, 700));
    // The partial resolves after the phrase ended: it is stale.
    decoders[0].pending[0].resolve(said('hel', 0.5));
    decoders[0].pending[1].resolve(said('hello', 0.8));
    decoders[1].pending[0].resolve(said('x', 0.1));
    await flush();
    expect(lines).toMatchObject([{ kind: 'final', seq: 1, text: 'hello', heardAtMs: 700 }]);
  });

  it('createSpeechEngine_WhenDecodersResolveOutOfOrder_ShouldPickBySureNotArrival', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(ended(1, 100));
    input.emit(ended(2, 200));
    // Phrase 2 finishes entirely before phrase 1; the lines still come out in phrase order, and the
    // surer decoder wins even though it answered last.
    decoders[1].pending[1].resolve(said('สอง', 0.9));
    decoders[0].pending[1].resolve(said('two', 0.3));
    await flush();
    expect(lines).toEqual([]);
    decoders[0].pending[0].resolve(said('one', 0.8));
    await flush();
    expect(lines).toEqual([]);
    decoders[1].pending[0].resolve(said('หนึ่ง', 0.2));
    await flush();
    expect(lines.map((l) => [l.seq, l.text, l.heardAtMs])).toEqual([
      [1, 'one', 100],
      [2, 'สอง', 200],
    ]);
  });

  it('createSpeechEngine_WhenStoppedDuringDecode_ShouldEmitNothingAndReleaseAfterTheDecode', async () => {
    const { input, decoders, lines, engine, start } = setup();
    await start();
    input.emit(ended(1, 100));
    const stopping = engine.stop();
    await flush();
    expect(input.stopped).toBe(1);
    // A decode is still running, so no model is released yet.
    expect(decoders.map((d) => d.released)).toEqual([0, 0]);
    decoders[0].pending[0].resolve(said('late', 0.9));
    decoders[1].pending[0].resolve(said('ช้า', 0.5));
    await stopping;
    expect(lines).toEqual([]);
    expect(decoders.map((d) => d.released)).toEqual([1, 1]);
    // Phrases after stop are ignored and a second stop is harmless.
    input.emit(ended(2, 200));
    await engine.stop();
    expect(decoders[0].pending).toHaveLength(1);
    expect(decoders.map((d) => d.released)).toEqual([1, 1]);
  });

  it('createSpeechEngine_WhenOneDecoderThrows_ShouldLetTheOtherWin', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(ended(1, 100));
    decoders[0].pending[0].reject(new RangeError('boom'));
    decoders[1].pending[0].resolve(said('สวัสดี', 0.2));
    await flush();
    expect(lines).toMatchObject([{ kind: 'final', seq: 1, lang: 'th' }]);
  });

  it('createSpeechEngine_WhenEveryDecoderThrows_ShouldDropThePhraseAndKeepSeq', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(ended(1, 100));
    decoders[0].pending[0].reject(new RangeError('boom'));
    decoders[1].pending[0].reject(new Error('bang'));
    await flush();
    expect(lines).toEqual([]);
    input.emit(ended(2, 200));
    decoders[0].pending[1].resolve(said('two', 0.5));
    decoders[1].pending[1].resolve(said('x', 0.1));
    await flush();
    expect(lines).toMatchObject([{ kind: 'final', seq: 1, text: 'two' }]);
  });

  it('createSpeechEngine_WhenDecoderThrows_ShouldLogOnlyModelIdAndErrorName', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { input, decoders, start } = setup();
    await start();
    input.emit(ended(1, 100));
    decoders[0].pending[0].reject(new RangeError('secret words'));
    decoders[1].pending[0].resolve(said('x', 0.1));
    await flush();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'speech decode failed: model model-en, RangeError',
    );
    warn.mockRestore();
  });

  it('createSpeechEngine_WhenPhraseEndsWithFinalPending_ShouldDeferNextPartialUntilTheFinalSettles', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(ended(1, 900));
    input.emit(growing(2));
    await flush();
    // Phrase 1's decodes are pending: phrase 2 has not started a decode on either decoder.
    expect(decoders[0].pending).toHaveLength(1);
    expect(decoders[1].pending).toHaveLength(1);
    decoders[0].pending[0].resolve(said('x', 0.1));
    await flush();
    expect(lines).toEqual([]);
    decoders[1].pending[0].resolve(said('สวัสดี', 0.9));
    await flush();
    // The Thai final landed, so the partial decodes with Thai and carries seq 2.
    expect(decoders[0].pending).toHaveLength(1);
    expect(decoders[1].pending).toHaveLength(2);
    decoders[1].pending[1].resolve(said('ครับ', 0.8));
    await flush();
    expect(lines).toMatchObject([
      { kind: 'final', seq: 1, lang: 'th' },
      { kind: 'partial', seq: 2, lang: 'th', text: 'ครับ' },
    ]);
  });

  it('createSpeechEngine_WhenPartialsArriveDuringADecode_ShouldDecodeOnlyTheLatestOnce', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    const first = new Float32Array(1);
    const second = new Float32Array(2);
    const third = new Float32Array(3);
    input.emit({ ...growing(1), samples: first });
    input.emit({ ...growing(1), samples: second });
    input.emit({ ...growing(1), samples: third });
    expect(decoders[0].pending).toHaveLength(1);
    decoders[0].pending[0].resolve(said('a', 0.5));
    await flush();
    // The skipped update `second` is gone; only the latest one is decoded.
    expect(decoders[0].pending).toHaveLength(2);
    expect(decoders[0].pending[1].samples).toBe(third);
    decoders[0].pending[1].resolve(said('abc', 0.5));
    await flush();
    expect(lines.map((l) => l.text)).toEqual(['a', 'abc']);
  });

  it('createSpeechEngine_WhenPartialInFlightForEndedPhrase_ShouldDecodeTheNextPhrasesLatestUpdate', async () => {
    const { input, decoders, lines, start } = setup();
    await start();
    input.emit(growing(1));
    input.emit(ended(1, 100));
    const next = new Float32Array(7);
    input.emit({ ...growing(2), samples: next });
    decoders[0].pending[0].resolve(said('stale', 0.5));
    decoders[0].pending[1].resolve(said('one', 0.8));
    decoders[1].pending[0].resolve(said('x', 0.1));
    await flush();
    expect(decoders[0].pending).toHaveLength(3);
    expect(decoders[0].pending[2].samples).toBe(next);
    decoders[0].pending[2].resolve(said('tw', 0.5));
    await flush();
    expect(lines).toMatchObject([
      { kind: 'final', seq: 1, text: 'one' },
      { kind: 'partial', seq: 2, text: 'tw' },
    ]);
  });

  it('createSpeechEngine_WhenStoppedDuringPartialDecode_ShouldEmitNothingAndReleaseAfterIt', async () => {
    const { input, decoders, lines, engine, start } = setup();
    await start();
    input.emit(growing(1));
    input.emit(growing(1));
    const stopping = engine.stop();
    await flush();
    expect(decoders.map((d) => d.released)).toEqual([0, 0]);
    decoders[0].pending[0].resolve(said('late', 0.9));
    await stopping;
    expect(lines).toEqual([]);
    expect(decoders[0].pending).toHaveLength(1);
    expect(decoders.map((d) => d.released)).toEqual([1, 1]);
  });
});
