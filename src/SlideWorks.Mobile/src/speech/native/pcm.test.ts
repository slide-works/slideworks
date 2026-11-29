import { describe, expect, it } from 'vitest';
import { createResampler, int16ToMono } from './pcm';
import { sine, tone } from './synthetic';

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
    // The filter looks 32 input samples ahead, so the last few outputs wait for the next chunk.
    expect(out.length).toBeGreaterThan(1580);
    expect(out.length).toBeLessThanOrEqual(1600);
    expect(out.slice(40).every((x) => Math.abs(x - 0.5) < 1e-4)).toBe(true);
  });

  it('Resampler_When44100To16k_ShouldGiveTheSameResultInAnyChunking', () => {
    const input = tone(500);
    const whole = Array.from(createResampler(44100).push(Float32Array.from(input)));
    const resampler = createResampler(44100);
    const parts: number[] = [];
    for (let at = 0; at < input.length; at += 333)
      parts.push(...resampler.push(input.subarray(at, at + 333)));
    expect(parts.length).toBe(whole.length);
    expect(Math.abs(whole.length - (input.length * 16000) / 44100)).toBeLessThan(16);
    parts.forEach((x, i) => expect(x).toBeCloseTo(whole[i]!, 5));
  });

  it('Resampler_When8kTo16k_ShouldDoubleTheSamples', () => {
    const out = createResampler(8000).push(Float32Array.from([0.1, 0.3]));
    expect(Array.from(out, (x) => +x.toFixed(2))).toEqual([0.1, 0.1, 0.3, 0.3]);
  });

  it('Resampler_WhenReset_ShouldStartTheNextStreamFromSilence', () => {
    const resampler = createResampler(48000);
    const input = sine(1000, 48000, 200);
    const first = Array.from(resampler.push(input));
    resampler.push(sine(5000, 48000, 77));
    resampler.reset();
    expect(Array.from(resampler.push(input))).toEqual(first);
  });

  describe.each([44100, 48000])('at %d Hz', (rate) => {
    const gainDb = (hz: number) => {
      const resampler = createResampler(rate);
      const input = sine(hz, rate, 500);
      // Feed in uneven chunks, as a stream arrives, and measure the settled part.
      const out: number[] = [];
      for (let at = 0; at < input.length; at += 997)
        out.push(...resampler.push(input.subarray(at, at + 997)));
      const settled = out.slice(200);
      const rms = (xs: number[]) => Math.sqrt(xs.reduce((sum, x) => sum + x * x, 0) / xs.length);
      return 20 * Math.log10(rms(settled) / (0.5 / Math.SQRT2));
    };

    it('Resampler_WhenA10kHzToneArrives_ShouldCutItByAtLeast40dB', () => {
      expect(gainDb(10000)).toBeLessThan(-40);
    });

    it('Resampler_WhenA1kHzToneArrives_ShouldPassItWithin1dB', () => {
      expect(Math.abs(gainDb(1000))).toBeLessThan(1);
    });

    it('Resampler_WhenSpeechBandTonesArrive_ShouldPassThemWithin1dB', () => {
      for (const hz of [300, 3000, 5000]) expect(Math.abs(gainDb(hz))).toBeLessThan(1);
    });
  });
});
