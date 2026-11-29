import { describe, expect, it } from 'vitest';
import { createResampler, int16ToMono } from './pcm';
import { tone } from './synthetic';

describe('int16ToMono', () => {
  it('Int16ToMono_WhenStereo_ShouldAverageTheChannels', () => {
    const data = Int16Array.from([16384, -16384, 32767, 32767]).buffer;
    const mono = int16ToMono(data, 2);
    expect(Array.from(mono)).toEqual([0, 32767 / 32768]);
  });
});

describe('createResampler', () => {
  it('Resampler_WhenAlready16k_ShouldPassSamplesThrough', () => {
    const samples = tone(20);
    expect(createResampler(16000).push(samples)).toBe(samples);
  });

  it('Resampler_When48kTo16k_ShouldKeepOneThirdOfTheSamplesAndTheLevel', () => {
    const out = createResampler(48000).push(new Float32Array(4800).fill(0.5));
    expect(out.length).toBe(1600);
    expect(out.every((x) => Math.abs(x - 0.5) < 1e-6)).toBe(true);
  });

  it('Resampler_When44100To16k_ShouldGiveTheSameResultInAnyChunking', () => {
    const input = tone(500);
    const whole = Array.from(createResampler(44100).push(Float32Array.from(input)));
    const resampler = createResampler(44100);
    const parts: number[] = [];
    for (let at = 0; at < input.length; at += 333)
      parts.push(...resampler.push(input.subarray(at, at + 333)));
    expect(parts.length).toBe(whole.length);
    expect(Math.abs(whole.length - (input.length * 16000) / 44100)).toBeLessThan(2);
    parts.forEach((x, i) => expect(x).toBeCloseTo(whole[i]!, 5));
  });

  it('Resampler_When8kTo16k_ShouldDoubleTheSamples', () => {
    const out = createResampler(8000).push(Float32Array.from([0.1, 0.3]));
    expect(Array.from(out, (x) => +x.toFixed(2))).toEqual([0.1, 0.1, 0.3, 0.3]);
  });
});
