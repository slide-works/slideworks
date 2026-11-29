// Raw microphone buffers to 16 kHz mono floats, in memory only.
export const TARGET_RATE = 16000;

export type PcmBuffer = { data: ArrayBuffer; sampleRate: number; channels: number };

// expo-audio delivers 16-bit little-endian PCM (the stream is created with encoding 'int16'), interleaved by channel.
// Returns one mono float per frame: the mean of the channels, scaled to -1..1.
export function int16ToMono(data: ArrayBuffer, channels: number): Float32Array {
  const view = new DataView(data);
  const frames = Math.floor(view.byteLength / 2 / channels);
  const mono = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      sum += view.getInt16((frame * channels + channel) * 2, true);
    }
    mono[frame] = sum / channels / 32768;
  }
  return mono;
}

export interface Resampler {
  push(samples: Float32Array): Float32Array;
}

// Streaming area resampler: each output sample is the mean of the input span it covers, so a downsample is low-passed
// (no aliasing from a plain pick) and chunk boundaries do not change the result. Upsampling repeats samples.
export function createResampler(fromRate: number, toRate: number = TARGET_RATE): Resampler {
  if (fromRate === toRate) return { push: (samples) => samples };
  const span = fromRate / toRate;
  let sum = 0;
  let filled = 0;
  return {
    push(samples) {
      const out: number[] = [];
      for (const x of samples) {
        let remaining = 1;
        while (remaining > 1e-9) {
          const take = Math.min(remaining, span - filled);
          sum += x * take;
          filled += take;
          remaining -= take;
          if (filled >= span - 1e-9) {
            out.push(sum / span);
            sum = 0;
            filled = 0;
          }
        }
      }
      return Float32Array.from(out);
    },
  };
}
