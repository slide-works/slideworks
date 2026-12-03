import { describe, expect, it } from 'vitest';
import type { Phrase } from '../types';
import {
  createPhraseSegmenter,
  FRAME_SAMPLES,
  MAX_PHRASE_SAMPLES,
  SPLIT_WINDOW_FRAMES,
} from './phraseSegmenter';
import { concat, hiss, overlay, speech, voice } from '../../test-support/synthetic';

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
    const { phrases } = run(hiss(1000, 0.002), speech(2000), hiss(1500, 0.002, 2));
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
    // About 200 ms of pre-roll before the speech at 1000 ms, and about 300 ms of silence after it.
    expect(end.startedAtMs).toBeGreaterThanOrEqual(1000 + 800);
    expect(end.startedAtMs).toBeLessThanOrEqual(1000 + 1000);
    expect(end.endedAtMs! - 1000).toBeGreaterThanOrEqual(3200);
    expect(end.endedAtMs! - 1000).toBeLessThanOrEqual(3400);
  });

  it('Segmenter_WhenShortPauseBetweenWords_ShouldKeepOnePhrase', () => {
    const { phrases } = run(
      hiss(500, 0.002),
      speech(800),
      hiss(200, 0.002),
      speech(800),
      hiss(1000, 0.002),
    );
    expect(phrases.filter((p) => p.endedAtMs !== null).length).toBe(1);
  });

  it('Segmenter_WhenTwoPhrases_ShouldGiveEachItsOwnId', () => {
    const { phrases } = run(
      hiss(500, 0.002),
      speech(800),
      hiss(900, 0.002),
      speech(800),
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
    const over = (amplitude: number) => {
      const bed = hiss(32000, 0.015, 5);
      const voice = new Float32Array(bed.length);
      voice.set(speech(1000, amplitude), 30000 * 16);
      return run(overlay(bed, voice));
    };
    expect(over(0.03).phrases).toEqual([]);
    expect(over(0.4).phrases.some((p) => p.endedAtMs !== null)).toBe(true);
  });

  it('Segmenter_WhenSpeechRunsPastTheCap_ShouldSplitWithNoGapOrOverlap', () => {
    const lead = hiss(500, 0.002);
    const input = concat(lead, speech(20000), hiss(1000, 0.002, 3));
    const { phrases } = run(lead, speech(20000), hiss(1000, 0.002, 3));
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    // 20 s of speech with no pause: a final at least every 4 s.
    expect(ended.length).toBeGreaterThanOrEqual(5);
    expect(ended.map((p) => p.id)).toEqual(ended.map((_, i) => i + 1));
    for (const phrase of ended.slice(0, -1)) {
      expect(phrase.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES);
      expect(phrase.samples.length).toBeGreaterThanOrEqual(
        MAX_PHRASE_SAMPLES - SPLIT_WINDOW_FRAMES * FRAME_SAMPLES,
      );
    }
    // The timestamps meet exactly, and the phrases are consecutive slices of the input: nothing lost or repeated.
    let at = Math.round(((ended[0]!.startedAtMs - 1000) * 16000) / 1000);
    ended.forEach((phrase, i) => {
      if (i > 0) expect(phrase.startedAtMs).toBe(ended[i - 1]!.endedAtMs);
      expect(Array.from(phrase.samples)).toEqual(
        Array.from(input.subarray(at, at + phrase.samples.length)),
      );
      at += phrase.samples.length;
    });
  });

  it('Segmenter_WhenACappedPhraseHasABriefPause_ShouldCutInThePause', () => {
    // A 250 ms pause (too short to end a phrase) 3 s into the speech, inside the cap's split window: the cut lands in
    // it, not mid-word.
    const { phrases } = run(
      hiss(500, 0.002),
      speech(3000),
      hiss(250, 0.002, 4),
      speech(3000),
      hiss(1000, 0.002, 3),
    );
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.length).toBe(2);
    const cutMs = ended[0]!.endedAtMs! - 1000;
    expect(cutMs).toBeGreaterThanOrEqual(500 + 3000);
    expect(cutMs).toBeLessThanOrEqual(500 + 3000 + 250);
    expect(ended[1]!.startedAtMs).toBe(ended[0]!.endedAtMs);
  });

  it('Segmenter_WhenSteadyNoiseFromStartup_ShouldLetGoOfItAndNotCapOrRepeat', () => {
    // Noise at rms 0.058, well above the start line a cold floor gives: it trips the detector once, then the floor is
    // re-learned from it and nothing more starts.
    const { phrases, segmenter } = run(hiss(20000, 0.1, 7));
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.length).toBe(1);
    expect(ended[0]!.samples.length).toBeLessThan(5 * 16000);
    expect(new Set(phrases.map((p) => p.id)).size).toBe(1);
    expect(segmenter.noiseFloor).toBeGreaterThan(0.04);
  });

  it('Segmenter_WhenSteadyNoiseBeginsMidStream_ShouldEndItsPhraseWithinAFewSeconds', () => {
    const { phrases } = run(hiss(1000, 0.002), hiss(12000, 0.1, 7));
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.length).toBe(1);
    expect(ended[0]!.samples.length).toBeLessThan(5 * 16000);
    expect(new Set(phrases.map((p) => p.id)).size).toBe(1);
  });

  it('Segmenter_WhenSpeechBurstsOverSteadyNoise_ShouldStillDetectEachOne', () => {
    const noise = hiss(14000, 0.1, 7);
    const bursts = new Float32Array(noise.length);
    bursts.set(speech(1500, 0.6), 6 * 16000);
    bursts.set(speech(1500, 0.6), 11 * 16000);
    const { phrases } = run(overlay(noise, bursts));
    // Whatever the first seconds of cold-start noise did, each burst is its own phrase after that.
    const ended = phrases.filter((p) => p.endedAtMs !== null && p.startedAtMs > 1000 + 5000);
    expect(ended.length).toBe(2);
    for (const p of ended) {
      expect(p.samples.length).toBeGreaterThan(1.5 * 16000);
      expect(p.samples.length).toBeLessThan(3.5 * 16000);
    }
  });

  // Longer than RECOVER_FRAMES (3 s), shorter than the 4 s cap with pre-roll and trailing silence: the recovery path must not take steady voice for noise.
  it('Segmenter_WhenVoiceIsSteadyWithAboutThreeDbOfRipple_ShouldStayOnePhrasePastTheRecoveryWindow', () => {
    const { phrases } = run(hiss(1000, 0.002), voice(3400, 0.2), hiss(1500, 0.002, 2));
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.length).toBe(1);
    expect(new Set(phrases.map((p) => p.id)).size).toBe(1);
    expect(ended[0]!.samples.length).toBeGreaterThan(3.4 * 16000);
  });

  it('Segmenter_WhenSpeechStartsInsideTheFirstFrames_ShouldDetectAndSegmentIt', () => {
    const { phrases } = run(
      voice(3000, 0.2),
      hiss(1500, 0.002, 2),
      speech(1000),
      hiss(1500, 0.002, 3),
    );
    const ended = phrases.filter((p) => p.endedAtMs !== null);
    expect(ended.map((p) => p.id)).toEqual([1, 2]);
    expect(ended[0]!.startedAtMs).toBe(1000);
    expect(ended[0]!.samples.length).toBeGreaterThan(3 * 16000);
  });

  it('Segmenter_WhenFlushedMidPhrase_ShouldEndIt', () => {
    const { phrases, segmenter } = run(hiss(500, 0.002), speech(1000));
    expect(phrases.every((p) => p.endedAtMs === null)).toBe(true);
    segmenter.flush();
    expect(phrases.at(-1)!.endedAtMs).not.toBeNull();
  });
});
