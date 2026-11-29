import { describe, expect, it } from 'vitest';
import type { Phrase } from '../types';
import { createPhraseSegmenter, MAX_PHRASE_SAMPLES } from './phraseSegmenter';
import { concat, hiss, tone } from './synthetic';

function run(...parts: Float32Array[]) {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(1000, (p) => phrases.push(p));
  // Feed in odd chunk sizes, as a microphone would.
  const all = concat(...parts);
  for (let at = 0; at < all.length; at += 1000) segmenter.push(all.subarray(at, at + 1000));
  return { phrases, segmenter };
}

describe('createPhraseSegmenter', () => {
  it('Segmenter_WhenOnlySilence_ShouldEmitNothing', () => {
    expect(run(hiss(5000, 0.002)).phrases).toEqual([]);
  });

  it('Segmenter_WhenSpeechThenSilence_ShouldEmitGrowingPhraseThenEnd', () => {
    const { phrases } = run(hiss(1000, 0.002), tone(2000), hiss(1500, 0.002, 2));
    const growing = phrases.filter((p) => p.endedAtMs === null);
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(growing.length).toBeGreaterThanOrEqual(3);
    expect(
      growing.every((p, i) => i === 0 || p.samples.length > growing[i - 1]!.samples.length),
    ).toBe(true);
    expect(ended.length).toBe(1);
    expect(new Set(phrases.map((p) => p.id)).size).toBe(1);
    const end = ended[0]!;
    expect(end.samples.length).toBeGreaterThan(2000 * 16);
    // About 200 ms of pre-roll before the speech at 1000 ms, and about 500 ms of silence after it.
    expect(end.startedAtMs).toBeGreaterThanOrEqual(1000 + 800);
    expect(end.startedAtMs).toBeLessThanOrEqual(1000 + 1000);
    expect(end.endedAtMs! - 1000).toBeGreaterThanOrEqual(3400);
    expect(end.endedAtMs! - 1000).toBeLessThanOrEqual(3600);
  });

  it('Segmenter_WhenShortPauseBetweenWords_ShouldKeepOnePhrase', () => {
    const { phrases } = run(
      hiss(500, 0.002),
      tone(800),
      hiss(300, 0.002),
      tone(800),
      hiss(1000, 0.002),
    );
    expect(phrases.filter((p) => p.endedAtMs !== null).length).toBe(1);
  });

  it('Segmenter_WhenTwoPhrases_ShouldGiveEachItsOwnId', () => {
    const { phrases } = run(
      hiss(500, 0.002),
      tone(800),
      hiss(900, 0.002),
      tone(800),
      hiss(900, 0.002),
    );
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.map((p) => p.id)).toEqual([1, 2]);
  });

  it('Segmenter_WhenNoiseDriftsUpSlowly_ShouldNotStartAPhraseAndShouldRaiseTheFloor', () => {
    const steps: Float32Array[] = [];
    // 0.002 up to 0.02 over 36 s, a step of 0.0005 each second (under the start line at every moment).
    for (let i = 0; i < 36; i++) steps.push(hiss(1000, 0.002 + i * 0.0005, i + 1));
    const { phrases, segmenter } = run(...steps);
    expect(phrases).toEqual([]);
    expect(segmenter.noiseFloor).toBeGreaterThan(0.004);
  });

  it('Segmenter_WhenFloorHasRisen_ShouldNeedLouderSpeechToStart', () => {
    const noisy = hiss(30000, 0.015, 5);
    const quietTone = tone(1000, 0.03);
    const { phrases } = run(noisy, quietTone, hiss(1000, 0.015, 6));
    expect(phrases).toEqual([]);
    const loud = run(noisy, tone(1000, 0.4), hiss(1000, 0.015, 6));
    expect(loud.phrases.some((p) => p.endedAtMs !== null)).toBe(true);
  });

  it('Segmenter_WhenSpeechRunsPastTheCap_ShouldEndAtFifteenSecondsAndStartAnother', () => {
    const { phrases } = run(hiss(500, 0.002), tone(20000), hiss(1000, 0.002, 3));
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.length).toBe(2);
    expect(ended[0]!.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES + 320);
    expect(ended[0]!.samples.length).toBeGreaterThanOrEqual(MAX_PHRASE_SAMPLES);
    expect(ended[1]!.id).toBe(2);
  });

  it('Segmenter_WhenFlushedMidPhrase_ShouldEndIt', () => {
    const { phrases, segmenter } = run(hiss(500, 0.002), tone(1000));
    expect(phrases.every((p) => p.endedAtMs === null)).toBe(true);
    segmenter.flush();
    expect(phrases.at(-1)!.endedAtMs).not.toBeNull();
  });
});
